'use client';

import { RuleEngineWorkspace } from '@/components/rules/RuleEngineWorkspace';

export default function WardenRulesPage() {
  return (
    <RuleEngineWorkspace
      allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}
    />
  );
}
