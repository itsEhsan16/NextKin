'use client';

import { isBlank, type ContentProject } from '@nextkin/shared/models';
import { useState } from 'react';

import { FieldRow, TextField } from '@/features/editor/components/fields';

import { Actions, errorText, Form, FormError, GUESS, type FormProps } from './ZeroCheckForms';

/**
 * ZERO 04's project question (2026-11-30): a guessed project, with the editor's own fields
 * (`ProjectsForm`), saved as the real project or removed. The name is the one thing that can't
 * stay blank; the stack and the line about it are optional, as they are in the editor.
 */
export function ProjectCheckForm({
  project,
  busy,
  error,
  onResolve,
}: FormProps & { project: ContentProject }) {
  const [name, setName] = useState(isBlank(project.name) ? '' : project.name);
  const [tech, setTech] = useState(project.tech ?? '');
  const [description, setDescription] = useState(project.description);
  const [tried, setTried] = useState(false);
  const save = () => {
    setTried(true);
    if (isBlank(name)) return;
    onResolve({
      kind: 'project',
      projectId: project.id,
      name: name.trim(),
      tech: tech.trim(),
      description: description.trim(),
    });
  };
  return (
    <Form title="Did you build this project?">
      <FieldRow>
        <TextField
          label="Project name"
          value={name}
          onChange={setName}
          placeholder="Project name"
          hint={
            errorText(
              tried && isBlank(name) ? 'Add the project’s name, or remove it.' : undefined,
            ) ?? GUESS
          }
          invalid={tried && isBlank(name)}
        />
        <TextField
          label="Stack (optional)"
          value={tech}
          onChange={setTech}
          maxLength={300}
          placeholder="e.g. React, Node.js, PostgreSQL"
        />
      </FieldRow>
      <TextField
        label="One line about it (optional)"
        value={description}
        onChange={setDescription}
        maxLength={300}
        placeholder="What it does and who it’s for"
      />
      <FormError text={error} />
      <Actions
        busy={busy}
        removeLabel="Remove this project"
        onSave={save}
        onRemove={() => onResolve({ kind: 'project', projectId: project.id, remove: true })}
      />
    </Form>
  );
}
