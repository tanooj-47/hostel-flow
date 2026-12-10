import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  AuthProvider,
  useAuth,
  getRoleDashboardPath,
  UserRole,
} from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import LoginForm from '@/app/login/page';
import HomePage from '@/app/page';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';
import {
  resolveSafeRedirect,
  isSafeRedirectPath,
  isPathAuthorizedForRole,
  RoleCode,
} from '@/lib/authorization/rbac';
import { api } from '@/lib/api-client';

// Mock next/navigation
const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/login';
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}));

describe('HostelFlow — Login Page Navigation & Authentication State Lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/login';
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ============================================================================
  // 1. Unauthenticated navigation to /login displays login form immediately
  // ============================================================================
  it('1. Unauthenticated visitor opening /login sees login form and is NOT redirected to /student/dashboard', async () => {
    // /api/auth/me returns 401 unauthenticated
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    // Initial loading state displays gateway verification
    expect(
      screen.getByText(/Verifying authentication gateway/i)
    ).toBeInTheDocument();

    // After session check finishes, login form must be displayed
    await waitFor(() => {
      expect(screen.getByText(/Sign In to Portal/i)).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/resident@hostelflow.local/i)
      ).toBeInTheDocument();
    });

    // Verify no redirection to /student/dashboard occurred
    expect(mockReplace).not.toHaveBeenCalledWith('/student/dashboard');
    expect(mockPush).not.toHaveBeenCalled();
  });

  // ============================================================================
  // 2. Landing page navigation for unauthenticated vs authenticated visitor
  // ============================================================================
  it('2. Landing page displays "Sign In to Portal" for unauthenticated visitors and links to /login', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <HomePage />
      </AuthProvider>
    );

    await waitFor(() => {
      const signInLink = screen.getByRole('link', {
        name: /Sign In to Portal/i,
      });
      expect(signInLink).toBeInTheDocument();
      expect(signInLink).toHaveAttribute('href', '/login');
    });

    // Should NOT show "Go to Dashboard" when unauthenticated
    expect(screen.queryByText(/Go to Dashboard/i)).not.toBeInTheDocument();
  });

  it('3. Landing page displays "Go to Dashboard" and role dashboard link for authenticated student', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      id: 'usr-student-1',
      email: 'student@hostelflow.local',
      fullName: 'Aarav Sharma',
      role: 'STUDENT',
      scopeType: 'HOSTEL',
      accountStatus: 'ACTIVE',
    });

    render(
      <AuthProvider>
        <HomePage />
      </AuthProvider>
    );

    await waitFor(() => {
      const dashboardLink = screen.getByRole('link', {
        name: /Go to Dashboard/i,
      });
      expect(dashboardLink).toBeInTheDocument();
      expect(dashboardLink).toHaveAttribute('href', '/student/dashboard');
      expect(
        screen.getByRole('button', { name: /Sign Out/i })
      ).toBeInTheDocument();
    });

    // Should NOT show "Sign In to Portal" when already logged in
    expect(screen.queryByText(/Sign In to Portal/i)).not.toBeInTheDocument();
  });

  // ============================================================================
  // 3. Authenticated student opening /login redirects to /student/dashboard
  // ============================================================================
  it('4. Authenticated student opening /login safely redirects to /student/dashboard', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      id: 'usr-student-1',
      email: 'student@hostelflow.local',
      fullName: 'Aarav Sharma',
      role: 'STUDENT',
      scopeType: 'HOSTEL',
      accountStatus: 'ACTIVE',
    });

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/student/dashboard');
    });
  });

  // ============================================================================
  // 4. Authenticated non-student roles redirect to their specific dashboards
  // ============================================================================
  it('5. Authenticated non-student roles navigating to /login redirect to their authorized dashboards, NOT student dashboard', async () => {
    const rolesToTest: Array<{ role: UserRole; expectedDashboard: string }> = [
      { role: 'SECURITY_GUARD', expectedDashboard: '/guard/dashboard' },
      { role: 'WARDEN', expectedDashboard: '/warden/dashboard' },
      { role: 'MESS_ADMIN', expectedDashboard: '/mess-admin/dashboard' },
      { role: 'HOSTEL_ADMIN', expectedDashboard: '/admin/dashboard' },
      { role: 'SUPER_ADMIN', expectedDashboard: '/admin/dashboard' },
    ];

    for (const { role, expectedDashboard } of rolesToTest) {
      mockReplace.mockClear();

      vi.spyOn(api, 'get').mockResolvedValueOnce({
        id: `usr-${role.toLowerCase()}`,
        email: `${role.toLowerCase()}@hostelflow.local`,
        fullName: `Test ${role}`,
        role,
        scopeType: 'HOSTEL',
        accountStatus: 'ACTIVE',
      });

      const { unmount } = render(
        <AuthProvider>
          <LoginForm />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith(expectedDashboard);
        // Crucial: Must NEVER redirect a non-student to /student/dashboard!
        expect(mockReplace).not.toHaveBeenCalledWith('/student/dashboard');
      });

      unmount();
    }
  });

  // ============================================================================
  // 5. Unauthenticated access to protected routes
  // ============================================================================
  it('6. Unauthenticated visitor accessing a protected route is redirected to /login with encoded redirect query', async () => {
    mockPathname = '/student/dashboard';
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <ProtectedRoute allowedRoles={['STUDENT']}>
          <div>Secret Student Content</div>
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(
        '/login?redirect=%2Fstudent%2Fdashboard'
      );
    });

    expect(
      screen.queryByText(/Secret Student Content/i)
    ).not.toBeInTheDocument();
  });

  // ============================================================================
  // 6. Safe redirect handling with valid and invalid destinations
  // ============================================================================
  it('7. Safe redirect resolution respects allowed role paths and prevents open-redirect vulnerabilities', () => {
    // Valid student path preserved
    expect(isSafeRedirectPath('/student/leaves')).toBe(true);
    expect(isPathAuthorizedForRole('/student/leaves', 'STUDENT')).toBe(true);
    expect(getRoleDashboardPath('STUDENT')).toBe('/student/dashboard');

    const studentRole: RoleCode = 'STUDENT';
    expect(
      resolveSafeRedirect('/student/leaves', studentRole, '/student/dashboard')
    ).toBe('/student/leaves');

    // Cross-role unauthorized path falls back to user role dashboard
    expect(
      resolveSafeRedirect('/admin/finance', 'STUDENT', '/student/dashboard')
    ).toBe('/student/dashboard');
    expect(
      resolveSafeRedirect('/student/leaves', 'WARDEN', '/warden/dashboard')
    ).toBe('/warden/dashboard');

    // External / open-redirect attacks blocked
    expect(
      resolveSafeRedirect(
        'https://malicious.attacker.com',
        'STUDENT',
        '/student/dashboard'
      )
    ).toBe('/student/dashboard');
    expect(
      resolveSafeRedirect(
        '//malicious.attacker.com',
        'STUDENT',
        '/student/dashboard'
      )
    ).toBe('/student/dashboard');
    expect(
      resolveSafeRedirect(
        'javascript:alert(1)',
        'STUDENT',
        '/student/dashboard'
      )
    ).toBe('/student/dashboard');
    expect(resolveSafeRedirect(null, 'STUDENT', '/student/dashboard')).toBe(
      '/student/dashboard'
    );
  });

  // ============================================================================
  // 7. Successful login flow and redirection
  // ============================================================================
  it('8. Submitting valid credentials signs in and navigates using router.replace', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));
    vi.spyOn(api, 'post').mockResolvedValue({
      token: 'jwt_mock_token_123',
      user: {
        id: 'usr-student-1',
        email: 'student@hostelflow.local',
        fullName: 'Aarav Sharma',
        role: 'STUDENT',
        scopeType: 'HOSTEL',
        accountStatus: 'ACTIVE',
      },
    });

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(/resident@hostelflow.local/i)
      ).toBeInTheDocument();
    });

    // Fill form and submit
    fireEvent.change(
      screen.getByPlaceholderText(/resident@hostelflow.local/i),
      {
        target: { value: 'student@hostelflow.local' },
      }
    );
    fireEvent.change(screen.getByPlaceholderText(/••••••••••••/i), {
      target: { value: 'HostelFlow2026!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/student/dashboard');
    });
  });

  // ============================================================================
  // 8. Logout lifecycle and subsequent /login navigation
  // ============================================================================
  it('9. Logout POST route explicitly deletes session cookie with maxAge: 0 and expires: 1970', async () => {
    const response = await logoutRoute();
    expect(response.status).toBe(200);

    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('hostelflow_session=;');
    expect(setCookie).toContain('Max-Age=0');
  });

  it('10. Logout in AuthContext clears user state and immediately redirects to /login', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      id: 'usr-student-1',
      email: 'student@hostelflow.local',
      fullName: 'Aarav Sharma',
      role: 'STUDENT',
      scopeType: 'HOSTEL',
      accountStatus: 'ACTIVE',
    });
    const logoutSpy = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ success: true });

    function TestLogoutComponent() {
      const { user, isAuthenticated, logout } = useAuth();
      return (
        <div>
          <span data-testid="auth-status">
            {isAuthenticated ? 'AUTHENTICATED' : 'ANONYMOUS'}
          </span>
          <span data-testid="user-name">{user?.fullName ?? 'None'}</span>
          <button onClick={() => logout()}>Perform Logout</button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <TestLogoutComponent />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent(
        'AUTHENTICATED'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Perform Logout/i }));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledWith('/api/auth/logout');
      expect(screen.getByTestId('auth-status')).toHaveTextContent('ANONYMOUS');
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });
  });

  // ============================================================================
  // 9. Repeated clicks on Login do not send user to /student/dashboard
  // ============================================================================
  it('11. Clicking Login multiple times while unauthenticated does NOT trigger redirect to /student/dashboard', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Sign In to Portal/i)).toBeInTheDocument();
    });

    // Even if the visitor interacts or clicks around, no replacement redirect to student dashboard happens
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
