import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { useCallback, useEffect, useState } from 'react';

/**
 * DecisionDNA Jira issue panel (UI Kit, plain JSX).
 *
 * Integration-pending: the Forge CLI bundles this source at deploy time
 * (resources[].path points here; there is no local bundling step). All data
 * shaping and every approval rule live in unit-tested backend modules; this
 * file is rendering plus invoke() calls only. Component names are the ones
 * exported by the installed @forge/react (v12): ButtonGroup, Lozenge, etc.
 */

const severityAppearance = (s) =>
  s === 'critical' ? 'danger' : s === 'high' ? 'warning' : 'default';

const driftAppearance = (d) =>
  d === 'violated' ? 'danger' : d === 'flagged' ? 'warning' : 'success';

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
                  <Button appearance="warning" onClick={() => onAction('dismiss', row.signalId)}>Dismiss</Button>
                  <Button onClick={() => onAction('updateAssumptions', row.signalId)}>Update assumptions</Button>
                </>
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
    async (action, signalId) => {
      const section = model?.sections.find((s) => s.rows.some((r) => r.signalId === signalId));
      if (!section) return;
      setBusy(true);
      try {
        const payload = { decisionId: section.decisionId, signalId };
        if (action === 'dismiss') payload.reason = 'Dismissed from the issue panel';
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
  if (model.empty) {
    return <Text>This issue is not linked to any recorded decision.</Text>;
  }
  return (
    <Stack space="space.200">
      <Text>{`${model.sections.length} decision(s) · approvals routed to ${model.routedTo ?? 'n/a'} · viewer ${model.actorCanAct ? 'can act' : 'read-only'}`}</Text>
      {model.sections.map((s) => (
        <SectionView key={s.decisionId} section={s} canAct={model.actorCanAct && !busy} onAction={onAction} />
      ))}
    </Stack>
  );
};

ForgeReconciler.render(<App />);
