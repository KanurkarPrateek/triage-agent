import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Checkbox,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Toggle,
  Label,
  User,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const pct = (score) => `${Math.round(score * 100)}%`;
const scoreAppearance = (score) => (score >= 0.6 ? 'removed' : score >= 0.45 ? 'moved' : 'default');

function Routing({ plan: rulePlan, aiPlan, applied, onApply, busy }) {
  const ruleEmpty = !rulePlan.priority && !rulePlan.assigneeAccountId && !rulePlan.labels.length && !rulePlan.components.length;
  const plan = ruleEmpty && aiPlan ? aiPlan : rulePlan;
  const empty = ruleEmpty && !aiPlan;
  return (
    <Stack space="space.100">
      <Inline space="space.075" alignBlock="center">
        <Heading as="h4">Routing</Heading>
        {ruleEmpty && aiPlan && <Lozenge appearance="new">AI suggestion</Lozenge>}
      </Inline>
      {empty ? (
        <Text>No routing rule matched. Ask a Jira admin to add rules on the Triage Agent settings page.</Text>
      ) : (
        <Stack space="space.050">
          {plan.priority && <Text>Priority: <Lozenge>{plan.priority}</Lozenge></Text>}
          {plan.assigneeAccountId && (
            <Inline space="space.050" alignBlock="center">
              <Text>Assignee:</Text>
              <User accountId={plan.assigneeAccountId} />
            </Inline>
          )}
          {plan.labels.length > 0 && <Text>Labels: {plan.labels.join(', ')}</Text>}
          {plan.components.length > 0 && <Text>Components: {plan.components.join(', ')}</Text>}
          <Text size="small" color="color.text.subtlest">Why: {plan.reasons.join('; ')}</Text>
          <Inline>
            <Button appearance={applied ? 'default' : 'primary'} onClick={() => onApply(ruleEmpty && Boolean(aiPlan))} isDisabled={busy}>
              {applied ? 'Apply again' : ruleEmpty && aiPlan ? 'Apply AI suggestion' : 'Apply routing'}
            </Button>
          </Inline>
        </Stack>
      )}
    </Stack>
  );
}

function Duplicates({ duplicates, onMerge, busy }) {
  const [target, setTarget] = useState(null);
  const [closeSource, setCloseSource] = useState(true);
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  return (
    <Stack space="space.100">
      <Heading as="h4">Possible duplicates</Heading>
      {duplicates.length === 0 && <Text>None found in recent requests.</Text>}
      {duplicates.map((d) => (
        <Box key={d.key} padding="space.100" backgroundColor="color.background.neutral.subtle">
          <Stack space="space.050">
            <Inline space="space.075" alignBlock="center" shouldWrap>
              <Link href={`/browse/${d.key}`} openNewTab>{d.key}</Link>
              <Lozenge appearance={scoreAppearance(d.score)}>{pct(d.score)} {d.source === 'ai' ? 'confident' : 'similar'}</Lozenge>
              <Lozenge>{d.status}</Lozenge>
            </Inline>
            <Text>{d.summary}</Text>
            {d.reason && <Text size="small" color="color.text.subtle">Why: {d.reason}</Text>}
            {target === d.key ? (
              <Stack space="space.050">
                <Checkbox label="Close this request as a duplicate" isChecked={closeSource} onChange={(e) => setCloseSource(e.target.checked)} />
                <Checkbox label="Tell the customer (public reply)" isChecked={notifyCustomer} onChange={(e) => setNotifyCustomer(e.target.checked)} />
                <Inline space="space.050">
                  <Button appearance="warning" isDisabled={busy} onClick={async () => { await onMerge(d.key, { closeSource, notifyCustomer }); setTarget(null); }}>
                    Confirm merge into {d.key}
                  </Button>
                  <Button appearance="subtle" onClick={() => setTarget(null)}>Cancel</Button>
                </Inline>
              </Stack>
            ) : d.open === false ? (
              // Merging into a closed request would hide the customer's problem in a dead ticket.
              <Text size="small" color="color.text.subtle">Already closed: listed for reference, not as a merge target.</Text>
            ) : (
              <Inline>
                <Button spacing="compact" onClick={() => setTarget(d.key)} isDisabled={busy}>Merge into {d.key}</Button>
              </Inline>
            )}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function AiSection({ ai, aiError, aiPending, aiAvailable, busy, onRun }) {
  if (!aiAvailable && !ai) return null;
  return (
    <Stack space="space.100">
      <Inline space="space.075" alignBlock="center">
        <Heading as="h4">AI triage</Heading>
        {ai && <Lozenge appearance="new">{ai.model}</Lozenge>}
      </Inline>
      {aiError && !aiPending && (
        <SectionMessage appearance="warning">
          <Text>{aiError.message}</Text>
        </SectionMessage>
      )}
      {aiPending ? (
        <Spinner label="AI is triaging this request" size="small" />
      ) : ai ? (
        <Stack space="space.050">
          <Text>{ai.summary}</Text>
          {ai.priority && (
            <Text>
              Suggested priority: <Lozenge>{ai.priority}</Lozenge> {ai.priorityReason}
            </Text>
          )}
        </Stack>
      ) : (
        <Text>Not run for this request yet.</Text>
      )}
      {aiAvailable && (
        <Inline>
          <Button spacing="compact" onClick={onRun} isDisabled={busy || aiPending}>
            {ai ? 'Run AI again' : 'Run AI triage'}
          </Button>
        </Inline>
      )}
    </Stack>
  );
}

function Reply({ templates, duplicates, busy, setBusy, setNotice }) {
  const [body, setBody] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const pick = async (opt) => {
    if (!opt) return;
    setBusy(true);
    try {
      const { body: text } = await invoke('previewReply', { templateId: opt.value, target: duplicates[0]?.key });
      setBody(text);
    } catch (e) {
      setNotice({ appearance: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      await invoke('sendReply', { body, isPublic });
      setBody('');
      setNotice({ appearance: 'success', text: isPublic ? 'Reply sent to the customer.' : 'Internal note added.' });
    } catch (e) {
      setNotice({ appearance: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack space="space.100">
      <Heading as="h4">Reply from a template</Heading>
      <Select
        placeholder="Choose a template"
        options={templates.map((t) => ({ label: t.name, value: t.id }))}
        onChange={pick}
      />
      {body !== '' && (
        <Stack space="space.075">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} resize="vertical" minimumRows={7} />
          <Inline space="space.075" alignBlock="center">
            <Toggle id="public" isChecked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            <Label labelFor="public">{isPublic ? 'Reply to customer' : 'Internal note'}</Label>
          </Inline>
          <Inline>
            <Button appearance="primary" onClick={send} isDisabled={busy}>
              {isPublic ? 'Send reply' : 'Add note'}
            </Button>
          </Inline>
        </Stack>
      )}
    </Stack>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    setError(null);
    try {
      setData(await invoke('getTriage'));
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    load();
  }, []);

  // While an AI job is queued, refresh every few seconds until its result arrives.
  useEffect(() => {
    if (!data?.aiPending) return undefined;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [data]);

  const run = async (fn, successText) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fn();
      const failed = (res?.steps || []).filter((s) => !s.ok);
      setNotice(
        failed.length
          ? { appearance: 'warning', text: `Done, but some steps failed: ${failed.map((s) => `${s.step} (${s.error || 'no matching transition'})`).join('; ')}` }
          : { appearance: 'success', text: successText },
      );
      await load();
    } catch (e) {
      setNotice({ appearance: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Triage failed"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Analysing request" />;

  return (
    <Stack space="space.200">
      {notice && (
        <SectionMessage appearance={notice.appearance}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      )}
      <AiSection
        ai={data.ai}
        aiError={data.aiError}
        aiPending={data.aiPending}
        aiAvailable={data.aiAvailable}
        busy={busy}
        onRun={() => run(() => invoke('runAi'), 'AI triage started. Results appear here in a few seconds.')}
      />
      <Routing
        plan={data.plan}
        aiPlan={data.aiPlan}
        applied={data.applied}
        busy={busy}
        onApply={(useAi) => run(() => invoke('applyRouting', { useAi }), 'Routing applied. Refresh to see the fields update.')}
      />
      <Duplicates
        duplicates={data.duplicates}
        busy={busy}
        onMerge={(targetKey, opts) => run(() => invoke('merge', { targetKey, ...opts }), `Merged into ${targetKey}.`)}
      />
      <Reply templates={data.templates} duplicates={data.duplicates} busy={busy} setBusy={setBusy} setNotice={setNotice} />
      <Text size="small" color="color.text.subtlest">Tip: ask Rovo "Triage this request" for a written summary.</Text>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
