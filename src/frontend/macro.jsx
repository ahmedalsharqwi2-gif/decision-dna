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

  // The macro frame can auto-size to 0 height (observed on the dev site as
  // a 760x0 frame, which also clipped the form's submit button). UI Kit
  // macros have no manifest height knob (viewportSize is Custom-UI only),
  // so the root Box carries an explicit minHeight in every render state.
  const frame = { minHeight: 'size.600' };
  if (error) {
    return (
      <Box xcss={frame}>
        <SectionMessage appearance="error" title="DecisionDNA could not load">
          <Text>{error}</Text>
        </SectionMessage>
      </Box>
    );
  }
  if (!data) {
    return (
      <Box xcss={frame}>
        <Text>Loading DecisionDNA...</Text>
      </Box>
    );
  }

  return (
    <Box xcss={frame}>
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
    </Box>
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

  // CONTAINMENT (docs/CROSS_PRODUCT_STORAGE.md): Forge storage is scoped
  // per product installation, so registering from Confluence would write
  // into the Confluence-side store, invisible to the Jira-primary
  // registry and drift engine. Disabled until the web-trigger bridge
  // ships; the form code above is kept for the bridge version.
  return (
    <Box>
      <Heading size="xsmall">Register this page as a decision source</Heading>
      <SectionMessage appearance="information" title="Temporarily unavailable">
        <Text>Registration from Confluence is not available in this release (decisions are registered and managed in Jira). Register from the Jira issue panel instead; this page will show the decision's health once linked.</Text>
      </SectionMessage>
    </Box>
  );
};

ForgeReconciler.render(<MacroApp />);
