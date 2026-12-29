import { useState } from 'react';
import { FormModal } from '../../../../shared/components/FormModal';
import { TextField } from '../../../../shared/components/TextField';
import { theme } from '../../../../shared/theme';
import type { ComposePort, ComposeVolumeMount, NewServiceConfig } from '../../types';
import { serviceNameError } from '../../utils/serviceNames';
import { useComposeEditor } from '../ComposeEditorProvider';
import { EnvironmentField } from '../fields/EnvironmentField';
import { ImageField } from '../fields/ImageField';
import { PortsField } from '../fields/PortsField';
import { RestartField } from '../fields/RestartField';
import { VolumeMountsField } from '../fields/VolumeMountsField';

interface AddServiceDialogProps {
  takenNames: string[];
  onAdd: (name: string, config: NewServiceConfig) => void;
  onClose: () => void;
}

export function AddServiceDialog({ takenNames, onAdd, onClose }: AddServiceDialogProps) {
  const { getResources } = useComposeEditor();
  const [name, setName] = useState('');
  const [image, setImage] = useState('');
  const [restart, setRestart] = useState('');
  const [ports, setPorts] = useState<ComposePort[]>([]);
  const [volumes, setVolumes] = useState<ComposeVolumeMount[]>([]);
  const [environment, setEnvironment] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const nameError = serviceNameError(name.trim(), takenNames);
  const imageError = image.trim() ? null : 'Enter an image';

  const submit = () => {
    setSubmitted(true);
    if (nameError || imageError) return;
    onAdd(name.trim(), {
      image: image.trim(),
      restart: restart || undefined,
      ports,
      volumes,
      environment,
    });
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
      <ImageField image={image} onChange={setImage} />
      <RestartField restart={restart} onChange={setRestart} />
      <PortsField ports={ports} onChange={setPorts} />
      <VolumeMountsField
        volumes={volumes}
        availableVolumes={Object.keys(getResources('volumes'))}
        onChange={setVolumes}
      />
      <EnvironmentField environment={environment} onChange={setEnvironment} />
    </FormModal>
  );
}
