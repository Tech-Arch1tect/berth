import { useState } from 'react';
import { FormModal } from '../../../../shared/components/FormModal';
import { TextField } from '../../../../shared/components/TextField';
import { theme } from '../../../../shared/theme';
import type { NewServiceConfig } from '../../types';
import { fieldsOf } from '../../utils/fields';
import { serviceNameError } from '../../utils/serviceNames';
import { useComposeEditor } from '../ComposeEditorProvider';
import { PortsField } from '../fields/PortsField';
import { VolumeMountsField } from '../fields/VolumeMountsField';
import { EnvironmentField, ImageField, RestartField } from '../fields/basicFields';

interface AddServiceDialogProps {
  takenNames: string[];
  onAdd: (name: string, config: NewServiceConfig) => void;
  onClose: () => void;
}

export function AddServiceDialog({ takenNames, onAdd, onClose }: AddServiceDialogProps) {
  const { getResources } = useComposeEditor();
  const [name, setName] = useState('');
  const [config, setConfig] = useState<NewServiceConfig>({ image: '' });
  const field = fieldsOf(config, (changes) => setConfig({ ...config, ...changes }));
  const [submitted, setSubmitted] = useState(false);
  const nameError = serviceNameError(name.trim(), takenNames);
  const image = config.image.trim();
  const imageError = image ? null : 'Enter an image';

  const submit = () => {
    setSubmitted(true);
    if (nameError || imageError) return;
    onAdd(name.trim(), { ...config, image });
  };

  return (
    <FormModal
      isOpen
      title="Add Service"
      size="xl"
      closeOnOverlayClick={false}
      onClose={onClose}
      onSubmit={submit}
      pending={false}
      error={submitted && !nameError ? imageError : null}
      submitLabel="Add Service"
      intro="Everything else, such as networks and health checks, can be set once it is added. Nothing is written until you save."
    >
      <TextField
        label="Name"
        labelClassName={`mb-2 block ${theme.forms.compact.heading}`}
        compact
        mono
        value={name}
        onChange={setName}
        error={submitted ? nameError : undefined}
        placeholder="my-service"
      />
      <ImageField {...field('image', '')} />
      <RestartField {...field('restart')} />
      <PortsField {...field('ports')} />
      <VolumeMountsField {...field('volumes')} available={Object.keys(getResources('volumes'))} />
      <EnvironmentField {...field('environment')} />
    </FormModal>
  );
}
