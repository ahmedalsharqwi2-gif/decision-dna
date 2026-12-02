import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
  Textfield,
  useProductContext,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';

/**
 * DecisionDNA Jira issue panel (UI Kit, plain JSX).
 *
 * Integration-pending: the Forge CLI bundles this source at deploy time
 * (resources[].path points here; there is no local bundling step). All data
 * shaping and every approval rule live in unit-tested backend modules; this
 * file is rendering plus invoke() calls only. Component names are the ones
 * exported by the installed @forge/react (v12): ButtonGroup, Lozenge, etc.
 *
 * The default `React` import MUST stay: the bundler's classic JSX transform
 * emits React.createElement calls, and ForgeReconciler.render(<App />) is
 * evaluated at module load. Without React in scope the bundle throws a
 * ReferenceError before the first render - the symptom is a permanent grey
 * loading skeleton with zero resolver invocations in the logs.
 */

const severityAppearance = (s) =>
  s === 'critical' ? 'danger' : s === 'high' ? 'warning' : 'default';

const driftAppearance = (d) =>
  d === 'violated' ? 'danger' : d === 'flagged' ? 'warning' : 'success';

const DismissControl = ({ onDismiss }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return <Button appearance="warning" onClick={() => setOpen(true)}>Dismiss</Button>;
  }
  return (
    <Inline space="space.100" alignBlock="center">
      <Textfield name="dd-dismiss-reason" placeholder="Dismissal reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button appearance="warning" isDisabled={reason.trim().length === 0} onClick={() => onDismiss(reason.trim())}>Confirm dismissal</Button>
      <Button onClick={() => setOpen(false)}>Cancel</Button>
    </Inline>
  );
};

const FinalReviewControl = ({ onVerdict }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return <Button appearance="primary" onClick={() => setOpen(true)}>Final review</Button>;
  }
  const ok = reason.trim().length > 0;
  return (
    <Inline space="space.100" alignBlock="center">
      <Textfield name="dd-verdict-reason" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button appearance="primary" isDisabled={!ok} onClick={() => onVerdict('uphold', reason.trim())}>Uphold</Button>
      <Button isDisabled={!ok} onClick={() => onVerdict('amend', reason.trim())}>Amend</Button>
      <Button appearance="warning" isDisabled={!ok} onClick={() => onVerdict('supersede', reason.trim())}>Supersede</Button>
      <Button onClick={() => setOpen(false)}>Cancel</Button>
    </Inline>
  );
};

const SectionView = ({ section, canAct, onAction }) => (
  <Box>
    <Inline space="space.100" alignBlock="center">
      <Heading size="small">{section.title}</Heading>
      <Lozenge appearance={driftAppearance(section.driftState)}>{section.driftState}</Lozenge>
      <Badge appearance="primary">{`risk ${section.riskScore}`}</Badge>
    </Inline>
    <Stack space="space.100">
      {section.rows.map((row) => (
        <Box key={row.signalId}>
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={severityAppearance(row.severity)}>{row.severity}</Lozenge>
            <Text>{`${row.ruleId} (${row.kind})`}</Text>
          </Inline>
          <Text>{row.summary}</Text>
          <Text>{`signal ${row.state} · review ${row.reviewState}`}</Text>
          {canAct && (
            <ButtonGroup>
              {row.state === 'open' && row.reviewState === 'none' && (
                <Button onClick={() => onAction('requestApproval', row.signalId)}>Request approval</Button>
              )}
              {row.reviewState === 'awaiting-manager' && (
                <>
                  <Button appearance="primary" onClick={() => onAction('confirm', row.signalId)}>Confirm</Button>
                  <DismissControl onDismiss={(reason) => onAction('dismiss', row.signalId, reason)} />
                  <Button onClick={() => onAction('updateAssumptions', row.signalId)}>Update assumptions</Button>
                </>
              )}
              {row.reviewState === 'open' && (
                <FinalReviewControl onVerdict={(verdict, reason) => onAction('finalReview', row.signalId, reason, verdict)} />
              )}
            </ButtonGroup>
          )}
        </Box>
      ))}
    </Stack>
  </Box>
);

const App = () => {
  useProductContext();
  const [model, setModel] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setModel(await invoke('getPanelData'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load panel data');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onAction = useCallback(
    async (action, signalId, reason, verdict) => {
      const section = model?.sections.find((s) => s.rows.some((r) => r.signalId === signalId));
      if (!section) return;
      setBusy(true);
      try {
        const payload = { decisionId: section.decisionId, signalId };
        if (action === 'dismiss') payload.reason = reason ?? '';
        if (action === 'finalReview') { payload.reason = reason ?? ''; payload.verdict = verdict; }
        if (action === 'updateAssumptions') {
          payload.assumptions = section.rows
            .filter((r) => r.signalId === signalId)
            .map((r, i) => ({ id: `panel-${i}`, statement: `Reviewed: ${r.summary}`, status: 'unchecked' }));
        }
        await invoke(action, payload);
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : `Action ${action} failed`);
      } finally {
        setBusy(false);
      }
    },
    [model, refresh],
  );

  if (error) {
    return (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!model) return <Text>Loading DecisionDNA...</Text>;
  return (
    <Stack space="space.200">
      {model.empty && <Text>This issue is not linked to any recorded decision.</Text>}
      {!model.empty && (
        <>
          <Text>{`${model.sections.length} decision(s) · approvals routed to ${model.routedTo ?? 'n/a'} · viewer ${model.actorCanAct ? 'can act' : 'read-only'}`}</Text>
          {model.sections.map((s) => (
            <SectionView key={s.decisionId} section={s} canAct={model.actorCanAct && !busy} onAction={onAction} />
          ))}
        </>
      )}
      <RegisterForm busy={busy} onDone={refresh} onError={setError} />
      <ProjectDecisions rows={model.projectDecisions ?? []} />
      <SeedButton busy={busy} onDone={refresh} onError={setError} />
    </Stack>
  );
};

const RegisterForm = ({ busy, onDone, onError }) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [assumptions, setAssumptions] = useState('');
  const [deadline, setDeadline] = useState('');
  if (!open) {
    return <Button onClick={() => setOpen(true)}>Register this issue as a decision</Button>;
  }
  const submit = async () => {
    try {
      await invoke('registerDecision', {
        title,
        assumptions,
        reviewDeadline: deadline,
      });
      setOpen(false);
      setTitle('');
      setAssumptions('');
      setDeadline('');
      await onDone();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Registration failed');
    }
  };
  return (
    <Box>
      <Heading size="small">Register as decision</Heading>
      <Stack space="space.100">
        <Box>
          <Label labelFor="dd-title">Title</Label>
          <Textfield name="dd-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Box>
        <Box>
          <Label labelFor="dd-assumptions">Assumptions (one per line)</Label>
          <TextArea name="dd-assumptions" value={assumptions} onChange={(e) => setAssumptions(e.target.value)} />
        </Box>
        <Box>
          <Label labelFor="dd-deadline">Review deadline (optional, ISO date)</Label>
          <Textfield name="dd-deadline" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Box>
        <ButtonGroup>
          <Button appearance="primary" isDisabled={busy || title.trim().length === 0} onClick={submit}>Register</Button>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
        </ButtonGroup>
      </Stack>
    </Box>
  );
};

const ProjectDecisions = ({ rows }) => {
  if (!rows || rows.length === 0) return null;
  return (
    <Box>
      <Heading size="small">All decisions in this project</Heading>
      <Stack space="space.100">
        {rows.map((r) => (
          <Inline key={r.decisionId} space="space.100" alignBlock="center">
            <Lozenge appearance={driftAppearance(r.driftState)}>{r.driftState}</Lozenge>
            <Text>{`${r.title} · risk ${r.riskScore} · ${r.openSignals} open / ${r.totalSignals} signal(s)`}</Text>
          </Inline>
        ))}
      </Stack>
    </Box>
  );
};

const SeedButton = ({ busy, onDone, onError }) => {
  const [result, setResult] = useState(null);
  const [projects, setProjects] = useState(null);
  const [choice, setChoice] = useState(null);
  const [working, setWorking] = useState(false);
  const pick = async () => {
    try {
      const r = await invoke('listDemoProjects');
      setProjects(r.projects);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not list projects');
    }
  };
  const run = async () => {
    if (!choice) return;
    setWorking(true);
    try {
      const r = await invoke('seedDemo', { projectKey: choice.value });
      setResult(
        r.created
          ? `Demo decision seeded in ${r.projectKey} (${r.decisionId})`
          : r.repaired
            ? `Demo decision in ${r.projectKey} repaired: risk breakdown backfilled and/or dependent decision added`
            : `Demo decision already seeded in ${r.projectKey}`,
      );
      await onDone();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Seed failed');
    } finally {
      setWorking(false);
    }
  };
  if (!projects) {
    return (
      <Box>
        <Button isDisabled={busy} onClick={pick}>Load demo data (synthetic)</Button>
        {result && <Text>{result}</Text>}
      </Box>
    );
  }
  return (
    <Box>
      <Text>Choose a project for the synthetic demo. It only adds clearly labelled demo decisions inside DecisionDNA, linked to up to three existing work items of that project. Nothing in Jira is changed.</Text>
      <Select
        placeholder="Select a project"
        options={projects.map((p) => ({ label: `${p.key} - ${p.name}`, value: p.key }))}
        onChange={(o) => setChoice(o)}
      />
      <Button appearance="primary" isDisabled={busy || working || !choice} onClick={run}>
        {choice ? `Create demo data in ${choice.value}` : 'Create demo data'}
      </Button>
      {result && <Text>{result}</Text>}
    </Box>
  );
};

ForgeReconciler.render(<App />);
