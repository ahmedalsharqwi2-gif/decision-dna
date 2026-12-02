import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Form,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  useForm,
  useProductContext,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';

/**
 * DecisionDNA Confluence macro (UI Kit, plain JSX).
 * Shows the health of decisions sourced from the current page and registers
 * the page as a decision source. Same plain-JSX constraint as the Jira panel
 * (see panel.jsx header); rendering and invoke() calls only.
 */

const driftAppearance = (d) =>
  d === 'violated' ? 'danger' : d === 'flagged' ? 'warning' : 'success';

const MacroApp = () => {
  useProductContext();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await invoke('getMacroData'));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <SectionMessage appearance="error" title="DecisionDNA could not load">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!data) return <Text>Loading DecisionDNA...</Text>;

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">DecisionDNA</Heading>
        <Badge appearance="primary">{`${data.decisions.length} decision(s)`}</Badge>
      </Inline>
      {data.decisions.length === 0 && (
        <Text>No decisions are sourced from this page yet.</Text>
      )}
      {data.decisions.map((d) => (
        <Box key={d.decisionId}>
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={driftAppearance(d.driftState)}>{d.driftState}</Lozenge>
            <Text>{d.title}</Text>
            <Badge appearance="primary">{`risk ${d.riskScore} (${d.riskBand})`}</Badge>
            <Text>{`status ${d.status} · project ${d.projectKey}`}</Text>
          </Inline>
        </Box>
      ))}
      <RegisterForm
        onRegistered={async (decisionId) => {
          setMessage(`Decision registered (${decisionId})`);
          await load();
        }}
      />
      {message && (
        <SectionMessage appearance="confirmation" title="Done">
          <Text>{message}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

const RegisterForm = ({ onRegistered }) => {
  const { handleSubmit, register, getFieldId } = useForm();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const onSubmit = async (formData) => {
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await invoke('registerDecisionFromPage', formData);
      await onRegistered(result.decisionId);
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box>
      <Heading size="xsmall">Register this page as a decision source</Heading>
      <Form onSubmit={handleSubmit(onSubmit)} submitButtonText={submitting ? 'Registering...' : 'Register decision'}>
        <Label labelFor={getFieldId('title')}>Decision title</Label>
        <Textfield name="title" {...register('title')} placeholder="Approve v2.4 release" />
        <Label labelFor={getFieldId('projectKey')}>Jira project key (for manager routing)</Label>
        <Textfield name="projectKey" {...register('projectKey')} placeholder="PAY" />
        <Label labelFor={getFieldId('reviewDeadline')}>Review deadline (optional, YYYY-MM-DD)</Label>
        <Textfield name="reviewDeadline" {...register('reviewDeadline')} placeholder="2027-03-31" />
      </Form>
      {formError && (
        <SectionMessage appearance="error" title="Registration failed">
          <Text>{formError}</Text>
        </SectionMessage>
      )}
    </Box>
  );
};

ForgeReconciler.render(<MacroApp />);
