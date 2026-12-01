import { invoke } from '@forge/bridge';
import ForgeReconciler, { Button, Stack, Text, useProductContext } from '@forge/react';
import React, { useEffect, useState } from 'react';

/**
 * Minimal "Hello" issue panel: proves the UI Kit pipeline end to end
 * (resource bundling, native render, resolver invoke) independent of the
 * full DecisionDNA panel.
 *
 * To use it, point the manifest resource path at this file:
 *   resources:
 *     - key: panel-ui
 *       path: src/frontend/panel-hello.jsx
 * That is a manifest path edit only - no new modules, no scope changes, so
 * `forge deploy` is enough and NO re-consent is triggered. Switch back to
 * src/frontend/panel.jsx afterwards.
 */

const App = () => {
  const context = useProductContext();
  const [reply, setReply] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const model = await invoke('getPanelData');
        setReply(`resolver OK: ${model.sections?.length ?? 0} decision(s)`);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'invoke failed');
      }
    })();
  }, []);

  return (
    <Stack space="space.100">
      <Text>DecisionDNA hello panel</Text>
      <Text>{`issue ${context?.extension?.issue?.key ?? 'unknown'}`}</Text>
      {reply && <Text>{reply}</Text>}
      {error && <Text>{`error: ${error}`}</Text>}
      <Button onClick={() => setReply(null)}>Reset</Button>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
