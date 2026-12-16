/**
 * The subject + scope of one attached state: the optional SUBJECT yields either a bare
 * record-key string or a full subject object (omitted, the run's context supplies the
 * record of the state's subject kind); the optional SCOPE is a boolean jq predicate — when
 * it is false the state is skipped for the run. Each is an authored templated-text value
 * (inline jq or a stored template that renders to it); `null` omits it.
 */
import type { TemplatedText } from '@tai42/api-client';
import type { ReactNode } from 'react';

import type { TemplateJqSuggestion } from './BindingJqField';
import { BindingTemplatedJqField } from './BindingTemplatedJqField';
import type { TemplatedTextCatalog } from './types';

export interface SubjectScopeFieldsProps {
  readonly subjectExpr: TemplatedText | null;
  readonly scopeExpr: TemplatedText | null;
  readonly onSubjectChange: (value: TemplatedText | null) => void;
  readonly onScopeChange: (value: TemplatedText | null) => void;
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
}

export function SubjectScopeFields({
  subjectExpr,
  scopeExpr,
  onSubjectChange,
  onScopeChange,
  suggestions,
  templates,
}: SubjectScopeFieldsProps): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <BindingTemplatedJqField
        label="Subject"
        description="Optional. The record key this binding reads and updates: a key string, or a full subject object. Left blank, the run's context gives it (on a conversation route, the conversation); a run whose context gives none is refused."
        value={subjectExpr}
        suggestions={suggestions}
        templates={templates}
        placeholder=".subject_id"
        onChange={onSubjectChange}
      />
      <BindingTemplatedJqField
        label="Scope"
        description="Optional. A jq condition; when it is false this state is skipped for the run."
        value={scopeExpr}
        suggestions={suggestions}
        templates={templates}
        onChange={onScopeChange}
      />
    </div>
  );
}
