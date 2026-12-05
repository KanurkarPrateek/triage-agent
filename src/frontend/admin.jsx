import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  Label,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
  Toggle,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const csv = (list) => (Array.isArray(list) ? list.join(', ') : list || '');
const newRule = () => ({ id: `r${Date.now().toString(36)}`, name: '', enabled: true, keywords: '', requestTypes: '', priority: '', labels: '', components: '', assigneeAccountId: '' });
const newTemplate = () => ({ id: `t${Date.now().toString(36)}`, name: '', body: '' });

function Field({ id, label, value, onChange, placeholder, type = 'text' }) {
  return (
    <Stack space="space.025">
      <Label labelFor={id}>{label}</Label>
      <Textfield id={id} type={type} value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Stack>
  );
}

function Switch({ id, label, checked, onChange }) {
  return (
    <Inline space="space.075" alignBlock="center">
      <Toggle id={id} isChecked={checked} onChange={(e) => onChange(e.target.checked)} />
      <Label labelFor={id}>{label}</Label>
    </Inline>
  );
}

function App() {
  const [cfg, setCfg] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);

  useEffect(() => {
    invoke('getConfig')
      .then((c) =>
        setCfg({
          ...c,
          settings: { ...c.settings, projectKeys: csv(c.settings.projectKeys) },
          rules: c.rules.map((r) => ({ ...r, keywords: csv(r.keywords), requestTypes: csv(r.requestTypes), labels: csv(r.labels), components: csv(r.components) })),
        }),
      )
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <SectionMessage appearance="error" title="Could not load settings"><Text>{error}</Text></SectionMessage>;
  if (!cfg) return <Spinner label="Loading settings" />;

  const setSetting = (k, v) => setCfg({ ...cfg, settings: { ...cfg.settings, [k]: v } });
  const setRule = (i, k, v) => setCfg({ ...cfg, rules: cfg.rules.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const setTemplate = (i, k, v) => setCfg({ ...cfg, templates: cfg.templates.map((t, j) => (j === i ? { ...t, [k]: v } : t)) });

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await invoke('saveConfig', { config: cfg });
      setNotice({ appearance: 'success', text: 'Saved.' });
    } catch (e) {
      setNotice({ appearance: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const setAi = (k, v) => setCfg({ ...cfg, ai: { ...cfg.ai, [k]: v } });
  const keyAction = async (fn, okText) => {
    setKeyBusy(true);
    setNotice(null);
    try {
      const status = await fn();
      setCfg((c) => ({ ...c, aiKeys: status }));
      setApiKey('');
      setNotice({ appearance: 'success', text: okText });
    } catch (e) {
      setNotice({ appearance: 'error', text: e.message });
    } finally {
      setKeyBusy(false);
    }
  };
  const provider = (cfg.aiProviders || []).find((p) => p.id === cfg.ai.provider) || { id: cfg.ai.provider, label: cfg.ai.provider, keyHint: '' };
  const keyStatus = cfg.aiKeys?.[provider.id] || {};
  const providerOptions = (cfg.aiProviders || []).map((p) => ({ label: p.label, value: p.id }));
  const modelOptions =
    provider.id === 'openai'
      ? (cfg.aiKeys?.openaiModels || []).map((id) => ({ label: id, value: id }))
      : (cfg.aiModels || []).map((m) => ({ label: m.label, value: m.id }));
  const modelField = provider.id === 'openai' ? 'openaiModel' : 'model';

  const s = cfg.settings;
  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h2">Triage Agent</Heading>
        <Text>
          Every new request in a service project is checked against your routing rules and compared with recent requests to find
          duplicates. Agents see the results in the Triage panel on each request, and can ask the Triage Agent in Rovo for help.
        </Text>
      </Stack>

      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}

      <Stack space="space.100">
        <Heading as="h3">Settings</Heading>
        <Switch id="enabled" label="Triage new requests automatically" checked={s.enabled} onChange={(v) => setSetting('enabled', v)} />
        <Switch id="autoApply" label="Apply routing automatically (off: only suggest it in the panel)" checked={s.autoApply} onChange={(v) => setSetting('autoApply', v)} />
        <Switch id="comment" label="Add an internal note when likely duplicates are found" checked={s.commentDuplicates} onChange={(v) => setSetting('commentDuplicates', v)} />
        <Inline space="space.200" shouldWrap>
          <Field id="lookback" label="Look for duplicates in the last N days" type="number" value={s.lookbackDays} onChange={(v) => setSetting('lookbackDays', v)} />
          <Field id="threshold" label="Duplicate threshold (0.1–0.95)" type="number" value={s.threshold} onChange={(v) => setSetting('threshold', v)} />
          <Field id="projects" label="Only these project keys (blank = all)" value={s.projectKeys} placeholder="HELP, IT" onChange={(v) => setSetting('projectKeys', v)} />
        </Inline>
      </Stack>


      <Stack space="space.100">
        <Heading as="h3">AI triage (bring your own key)</Heading>
        <Text>
          Uses your own Anthropic or OpenAI API key, so AI triage uses no Rovo credits: you pay your AI provider directly at your
          own rates. For each request the AI triages, the summary, description and request type, plus short excerpts of up to 10
          similar earlier requests, are sent to the provider you choose. The AI writes a summary, suggests a priority and routing
          rule, judges duplicates and drafts a reply. It never changes a request by itself: agents apply its suggestions.
        </Text>
        <Stack space="space.025">
          <Label labelFor="aiProvider">Provider</Label>
          <Select
            inputId="aiProvider"
            options={providerOptions}
            value={providerOptions.find((o) => o.value === provider.id)}
            onChange={(opt) => {
              if (!opt) return;
              setApiKey('');
              setAi('provider', opt.value);
            }}
          />
        </Stack>
        <Box padding="space.150" backgroundColor="color.background.neutral.subtle">
          <Stack space="space.100">
            {/* The lozenge sits beside the text, not inside it: inside Text it was clipped to "n..". */}
            <Inline space="space.100" alignBlock="center">
              <Text>{provider.label} key:</Text>
              {keyStatus.keySet ? <Lozenge appearance="success">saved {keyStatus.keyHint}</Lozenge> : <Lozenge>not set</Lozenge>}
            </Inline>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Field
                id="apikey"
                type="password"
                label={keyStatus.keySet ? `Replace ${provider.label} key` : `${provider.label} API key`}
                value={apiKey}
                placeholder={provider.keyHint}
                onChange={setApiKey}
              />
              <Button
                appearance="primary"
                isDisabled={keyBusy || !apiKey.trim()}
                onClick={() => keyAction(() => invoke('saveAiKey', { provider: provider.id, apiKey, model: cfg.ai.model }), `Key checked with ${provider.label} and saved.`)}
              >
                {keyBusy ? 'Checking…' : 'Check and save key'}
              </Button>
              {keyStatus.keySet && (
                <Button appearance="subtle" isDisabled={keyBusy} onClick={() => keyAction(() => invoke('deleteAiKey', { provider: provider.id }), 'Key removed.')}>
                  Remove key
                </Button>
              )}
            </Inline>
            <Text size="small" color="color.text.subtlest">
              Keys are stored in Forge encrypted secret storage, one per provider. They are never shown again or sent to browsers.
            </Text>
          </Stack>
        </Box>
        <Stack space="space.025">
          <Label labelFor="aiModel">Model</Label>
          {provider.id === 'openai' && modelOptions.length === 0 ? (
            <Text>Save an OpenAI key first; the models it can use appear here.</Text>
          ) : (
            <Select
              inputId="aiModel"
              options={modelOptions}
              value={modelOptions.find((m) => m.value === cfg.ai[modelField]) || null}
              placeholder={provider.id === 'openai' ? 'Default: a current GPT model the key can use' : undefined}
              onChange={(opt) => opt && setAi(modelField, opt.value)}
            />
          )}
        </Stack>
        <Switch id="aiEnabled" label="Use AI triage" checked={cfg.ai.enabled} onChange={(v) => setAi('enabled', v)} />
        <Switch id="aiOnCreate" label="Run AI automatically on every new request (off: only when an agent clicks Run AI)" checked={cfg.ai.onCreate} onChange={(v) => setAi('onCreate', v)} />
        <Text size="small" color="color.text.subtlest">Remember to click Save settings after changing the provider, model or switches.</Text>
      </Stack>

      <Stack space="space.100">
        <Heading as="h3">Routing rules</Heading>
        <Text>
          A rule matches when any keyword appears in the summary or description, or when the request type matches. Lists are
          comma-separated. When several rules match, the highest priority wins, labels and components are combined, and the
          best-matching rule's assignee is used.
        </Text>
        {cfg.rules.length === 0 && <Text>No rules yet.</Text>}
        {cfg.rules.map((r, i) => (
          <Box key={r.id} padding="space.150" backgroundColor="color.background.neutral.subtle">
            <Stack space="space.100">
              <Inline space="space.200" alignBlock="end" shouldWrap>
                <Field id={`n${i}`} label="Rule name" value={r.name} placeholder="VPN problems" onChange={(v) => setRule(i, 'name', v)} />
                <Switch id={`e${i}`} label="Enabled" checked={r.enabled !== false} onChange={(v) => setRule(i, 'enabled', v)} />
                <Button appearance="subtle" onClick={() => setCfg({ ...cfg, rules: cfg.rules.filter((_, j) => j !== i) })}>Delete</Button>
              </Inline>
              <Inline space="space.200" shouldWrap>
                <Field id={`k${i}`} label="Keywords" value={r.keywords} placeholder="vpn, remote access" onChange={(v) => setRule(i, 'keywords', v)} />
                <Field id={`rt${i}`} label="Request types" value={r.requestTypes} placeholder="Get IT help" onChange={(v) => setRule(i, 'requestTypes', v)} />
                <Field id={`p${i}`} label="Priority" value={r.priority} placeholder="High" onChange={(v) => setRule(i, 'priority', v)} />
              </Inline>
              <Inline space="space.200" shouldWrap>
                <Field id={`l${i}`} label="Labels" value={r.labels} placeholder="network" onChange={(v) => setRule(i, 'labels', v)} />
                <Field id={`c${i}`} label="Components" value={r.components} placeholder="Network" onChange={(v) => setRule(i, 'components', v)} />
                <Field id={`a${i}`} label="Assignee account ID" value={r.assigneeAccountId} placeholder="5b10a2844c20165700ede21g" onChange={(v) => setRule(i, 'assigneeAccountId', v)} />
              </Inline>
            </Stack>
          </Box>
        ))}
        <Inline>
          <Button onClick={() => setCfg({ ...cfg, rules: [...cfg.rules, newRule()] })}>Add rule</Button>
        </Inline>
      </Stack>

      <Stack space="space.100">
        <Heading as="h3">Reply templates</Heading>
        <Text>Placeholders: {'{{reporter}} {{summary}} {{key}} {{status}} {{agent}} {{target}}'} ({'{{target}}'} is the top likely duplicate).</Text>
        {cfg.templates.map((t, i) => (
          <Box key={t.id} padding="space.150" backgroundColor="color.background.neutral.subtle">
            <Stack space="space.100">
              <Inline space="space.200" alignBlock="end">
                <Field id={`tn${i}`} label="Template name" value={t.name} onChange={(v) => setTemplate(i, 'name', v)} />
                <Button appearance="subtle" onClick={() => setCfg({ ...cfg, templates: cfg.templates.filter((_, j) => j !== i) })}>Delete</Button>
              </Inline>
              <TextArea value={t.body} onChange={(e) => setTemplate(i, 'body', e.target.value)} resize="vertical" minimumRows={5} />
            </Stack>
          </Box>
        ))}
        <Inline>
          <Button onClick={() => setCfg({ ...cfg, templates: [...cfg.templates, newTemplate()] })}>Add template</Button>
        </Inline>
      </Stack>

      <Inline>
        <Button appearance="primary" onClick={save} isDisabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Button>
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
