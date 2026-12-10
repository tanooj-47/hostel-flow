'use client';

import React from 'react';
import { RuleEngineWorkspace } from '@/components/rules/RuleEngineWorkspace';

export default function AdminRulesPage() {
  return <RuleEngineWorkspace allowedRoles={['HOSTEL_ADMIN', 'SUPER_ADMIN']} />;
}
