import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  TextArea,
  Textfield,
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
  const [projectKey, setProjectKey] = useState('');
  const [title, setTitle] = useState('');
  const [assumptions, setAssumptions] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);

  const submit = async () => {
    setBusy(true);
    setFormError(null);
    try {
      const result = await invoke('registerDecisionFromPage', { projectKey, title, assumptions });
      setTitle('');
      setAssumptions('');
      await onRegistered(result.decisionId);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  // Storage is scoped per product installation (docs/CROSS_PRODUCT_STORAGE.md):
  // a decision registered here lives in the Confluence-side store and is
  // tracked by the Confluence page events. It is separate from decisions
  // registered in Jira. The label below says so to the user.
  return (
    <Box>
      <Heading size="xsmall">Register this page as a decision source</Heading>
      <Stack space="space.100">
        <SectionMessage appearance="information" title="Confluence-side registry">
          <Text>Decisions registered here are stored in the Confluence install and watched through this page's edits. They are separate from decisions registered in Jira.</Text>
        </SectionMessage>
        <Box>
          <Label labelFor="dd-project">Jira project key (for routing)</Label>
          <Textfield name="dd-project" value={projectKey} onChange={(e) => setProjectKey(e.target.value)} />
        </Box>
        <Box>
          <Label labelFor="dd-title">Title</Label>
          <Textfield name="dd-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Box>
        <Box>
          <Label labelFor="dd-assumptions">Assumptions (one per line)</Label>
          <TextArea name="dd-assumptions" value={assumptions} onChange={(e) => setAssumptions(e.target.value)} />
        </Box>
        <Button appearance="primary" isDisabled={busy || title.trim().length === 0 || projectKey.trim().length === 0} onClick={submit}>Register</Button>
        {formError && (
          <SectionMessage appearance="error" title="Could not register">
            <Text>{formError}</Text>
          </SectionMessage>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(<MacroApp />);
