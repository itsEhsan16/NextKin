import { useState } from 'react';
import { View } from 'react-native';

import { isBlank, type ContentProject } from '@/data/models';
import { TextField, useFieldChain } from '@/ui/TextField';

import { GUESS, useStyles, type CheckFormProps } from './ZeroCheckForms';
import { CheckButtons, CheckHeader } from './ZeroCheckParts';

/**
 * A guessed project (spec-derived from ZERO 04's layout, 2026-11-30): someone starting out shows
 * what they built, so the draft guesses a project and asks it like a role. The name can't stay
 * blank; the stack and the line about it are optional, as they are in the editor. Save confirms
 * what is on screen; Delete drops the project, which resolves it as surely (V2 §7.9).
 */
export function ProjectCheckForm({
  project,
  ...props
}: CheckFormProps & { project: ContentProject }) {
  const styles = useStyles();
  const link = useFieldChain(3);
  const [name, setName] = useState(isBlank(project.name) ? '' : project.name);
  const [tech, setTech] = useState(project.tech ?? '');
  const [description, setDescription] = useState(project.description);
  const [tried, setTried] = useState(false);

  const nameError = tried && isBlank(name) ? 'Add the project’s name, or delete it.' : undefined;

  const save = () => {
    setTried(true);
    if (isBlank(name)) return;
    props.onResolve({
      kind: 'project',
      projectId: project.id,
      name,
      tech,
      description,
    });
  };

  return (
    <View>
      <CheckHeader
        title="Did you build this project?"
        subtitle={props.subtitle}
        onClose={props.onClose}
      />
      <View style={styles.fields}>
        <TextField
          {...link(0)}
          label="Project name"
          icon="Folder"
          value={name}
          onChangeText={setName}
          helper={GUESS}
          error={nameError}
          autoCapitalize="words"
        />
        <TextField
          {...link(1)}
          label="Stack (optional)"
          icon="Code02"
          value={tech}
          onChangeText={setTech}
          placeholder="e.g. React, Node.js, PostgreSQL"
          maxLength={300}
        />
        <TextField
          {...link(2)}
          label="One line about it (optional)"
          icon="Edit03"
          value={description}
          onChangeText={setDescription}
          placeholder="What it does and who it’s for"
          error={props.error}
          maxLength={300}
        />
      </View>
      <CheckButtons
        deleteLabel="Delete this project"
        busy={props.busy}
        onSave={save}
        onDelete={() => props.onResolve({ kind: 'project', projectId: project.id, remove: true })}
      />
    </View>
  );
}
