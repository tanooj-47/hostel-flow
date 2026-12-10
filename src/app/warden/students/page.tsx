'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { Modal } from '@/components/ui/Modal';
import { api } from '@/lib/api-client';
import { Search, Eye } from 'lucide-react';

interface StudentListItem {
  id: string;
  rollNumber: string;
  department: string;
  academicYear: number;
  currentLocationState: string;
  user: {
    fullName: string;
    email: string;
    phoneNumber?: string | null;
  };
  roomNumber?: string;
  hostelName?: string;
}

export default function WardenStudentsPage() {
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] =
    useState<StudentListItem | null>(null);

  useEffect(() => {
    async function loadStudents() {
      try {
        const data = await api.get<StudentListItem[]>('/api/students');
        setStudents(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load students:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadStudents();
  }, []);

  const filtered = students.filter((s) => {
    const q = searchQuery.toLowerCase();
    return (
      s.user.fullName.toLowerCase().includes(q) ||
      s.rollNumber.toLowerCase().includes(q) ||
      s.user.email.toLowerCase().includes(q)
    );
  });

  const columns: Column<StudentListItem>[] = [
    {
      header: 'Student Name',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.user.fullName}
          </p>
          <p className="text-[10px] text-slate-400">{row.user.email}</p>
        </div>
      ),
    },
    {
      header: 'Roll Number',
      accessorKey: 'rollNumber',
      className: 'font-mono text-xs text-slate-700',
    },
    {
      header: 'Program / Year',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.department || 'General'} &bull; Year {row.academicYear}
        </span>
      ),
    },
    {
      header: 'Location State',
      cell: (row) => (
        <Badge
          variant={row.currentLocationState === 'INSIDE' ? 'success' : 'amber'}
          size="sm"
        >
          {row.currentLocationState === 'INSIDE' ? 'PRESENT' : 'AWAY'}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      cell: (row) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setSelectedStudent(row)}
          leftIcon={<Eye className="h-3.5 w-3.5" />}
        >
          Profile
        </Button>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Resident Directory"
        pageDescription="Search and view enrolled student profiles, room allotments, and contact details"
      >
        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="max-w-md">
              <Input
                placeholder="Search by student name, roll number, or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Enrolled Hostel Residents ({filtered.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={filtered}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No students found matching your search criteria."
            />
          </CardContent>
        </Card>

        {/* Modal Profile Inspection */}
        {selectedStudent && (
          <Modal
            isOpen={!!selectedStudent}
            onClose={() => setSelectedStudent(null)}
            title="Resident Profile Details"
          >
            <div className="space-y-4 text-xs">
              <div className="flex items-center space-x-3 border-b border-slate-100 pb-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">
                  {selectedStudent.user.fullName.charAt(0)}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {selectedStudent.user.fullName}
                  </h4>
                  <p className="text-slate-500">{selectedStudent.user.email}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Roll Number
                  </span>
                  <p className="font-semibold text-slate-800">
                    {selectedStudent.rollNumber}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Department
                  </span>
                  <p className="font-semibold text-slate-800">
                    {selectedStudent.department || 'N/A'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Academic Year
                  </span>
                  <p className="font-semibold text-slate-800">
                    Year {selectedStudent.academicYear}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Turnstile State
                  </span>
                  <p className="font-semibold text-slate-800">
                    {selectedStudent.currentLocationState}
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedStudent(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
