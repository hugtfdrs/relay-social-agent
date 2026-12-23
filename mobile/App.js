import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  Switch,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DEFAULT_SERVER_URL, relayApi } from './src/api';

/**
 * Relay Mobile Companion (React Native / Expo)
 * Connects directly to your Relay backend for:
 *  - Instant One-Tap Kill Switch (halts all 6 platforms)
 *  - Personal Chat & Quick Commands
 *  - Unified Inbox Approval Queue
 *  - Explicit Device & Action Permission Controls
 */
export default function App() {
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [state, setState] = useState(null);
  const [tab, setTab] = useState('home'); // home | chat | permissions
  const [chatInput, setChatInput] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const data = await relayApi(serverUrl, '/api/state');
      setState(data);
      setError('');
    } catch (err) {
      setError(`Could not reach ${serverUrl} (${err.message})`);
    }
  }

  useEffect(() => {
    refresh();
  }, [serverUrl]);

  async function toggleKillSwitch(next) {
    try {
      await relayApi(serverUrl, '/api/agent/kill-switch', {
        method: 'POST',
        body: JSON.stringify({
          enabled: next,
          reason: next ? null : 'Mobile companion kill switch',
          source: 'mobile',
        }),
      });
      await refresh();
    } catch (err) {
      Alert.alert('Kill Switch Error', err.message);
    }
  }

  async function sendChat(text) {
    const clean = (text || chatInput).trim();
    if (!clean) return;
    setChatInput('');
    await relayApi(serverUrl, '/api/chat', {
      method: 'POST',
      body: JSON.stringify({ text: clean, source: 'mobile' }),
    });
    await refresh();
  }

  async function togglePermission(key, currentStatus) {
    const nextStatus = currentStatus === 'granted' ? 'denied' : 'granted';
    await relayApi(serverUrl, `/api/permissions/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await refresh();
  }

  const armed = Boolean(state?.agent?.enabled);
  const pending = (state?.inbox || []).filter((m) => m.status === 'pending_approval' || m.status === 'paused_by_killswitch');

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />

      {/* Persistent One-Tap Kill Switch Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>Relay</Text>
          <Text style={styles.sub}>{armed ? 'Armed · 6 platforms' : 'PAUSED · Kill Switch ON'}</Text>
        </View>
        <TouchableOpacity
          style={[styles.killBtn, armed ? styles.killArmed : styles.killPaused]}
          onPress={() => toggleKillSwitch(!armed)}
          activeOpacity={0.85}
        >
          <Text style={styles.killBtnText}>{armed ? 'Turn Off Agent' : 'Resume Agent'}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {!!error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TextInput
              style={styles.urlInput}
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
              placeholder="http://192.168.1.x:3000"
            />
          </View>
        )}

        {tab === 'home' && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Pending Approvals ({pending.length})</Text>
              {pending.map((m) => (
                <View key={m.id} style={styles.itemRow}>
                  <Text style={styles.itemTitle}>
                    {m.platform.toUpperCase()} · {m.sender}
                  </Text>
                  <Text style={styles.itemBody}>{m.text}</Text>
                  <TouchableOpacity
                    style={styles.approveBtn}
                    onPress={async () => {
                      await relayApi(serverUrl, `/api/inbox/${m.id}/approve`, { method: 'POST', body: '{}' });
                      refresh();
                    }}
                  >
                    <Text style={styles.approveBtnText}>Approve &amp; Send</Text>
                  </TouchableOpacity>
                </View>
              ))}
              {pending.length === 0 && <Text style={styles.muted}>Inbox is clear.</Text>}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Quick Agent Commands</Text>
              <View style={styles.chipWrap}>
                {['Give me my daily digest', 'Simulate a WhatsApp DM', 'Request microphone permission'].map((cmd) => (
                  <TouchableOpacity key={cmd} style={styles.chip} onPress={() => { setTab('chat'); sendChat(cmd); }}>
                    <Text style={styles.chipText}>{cmd}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </>
        )}

        {tab === 'chat' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Personal Chatbot</Text>
            {(state?.chat || []).map((msg) => (
              <View key={msg.id} style={[styles.bubble, msg.role === 'user' ? styles.userBubble : styles.botBubble]}>
                <Text style={msg.role === 'user' ? styles.userText : styles.botText}>{msg.text}</Text>
              </View>
            ))}
            <View style={styles.chatRow}>
              <TextInput
                style={styles.chatInput}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Ask Relay or say 'turn off agent'…"
              />
              <TouchableOpacity style={styles.sendBtn} onPress={() => sendChat()}>
                <Text style={styles.sendText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {tab === 'permissions' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Device &amp; Action Permissions</Text>
            {(state?.permissions || []).map((p) => (
              <View key={p.key} style={styles.permRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.itemTitle}>{p.label}</Text>
                  <Text style={styles.muted}>{p.description}</Text>
                </View>
                <Switch
                  value={p.status === 'granted'}
                  onValueChange={() => togglePermission(p.key, p.status)}
                  trackColor={{ true: '#0F766E', false: '#CFC9BC' }}
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Bottom Tabs */}
      <View style={styles.tabs}>
        {[
          { id: 'home', label: 'Home' },
          { id: 'chat', label: 'Chat' },
          { id: 'permissions', label: 'Permissions' },
        ].map((t) => (
          <TouchableOpacity key={t.id} style={styles.tabBtn} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && styles.tabActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FAF9F6' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#E5E1D8',
    backgroundColor: '#FFFFFF',
  },
  brand: { fontSize: 20, fontWeight: '700', color: '#171715' },
  sub: { fontSize: 12, color: '#68645C', marginTop: 2 },
  killBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 },
  killArmed: { backgroundColor: '#DC2626' },
  killPaused: { backgroundColor: '#0F766E' },
  killBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  body: { padding: 16, gap: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E5E1D8', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#171715', marginBottom: 4 },
  itemRow: { paddingVertical: 10, borderTopWidth: 1, borderColor: '#EEECE6', gap: 6 },
  itemTitle: { fontWeight: '600', color: '#171715', fontSize: 13.5 },
  itemBody: { color: '#3F3D38', fontSize: 13.5 },
  muted: { color: '#78736A', fontSize: 12.5 },
  approveBtn: { alignSelf: 'flex-start', backgroundColor: '#0F766E', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  approveBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 12.5 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#F3F1EC', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  chipText: { fontSize: 12.5, color: '#171715', fontWeight: '500' },
  bubble: { padding: 11, borderRadius: 12, maxWidth: '88%' },
  botBubble: { backgroundColor: '#F3F1EC', alignSelf: 'flex-start' },
  userBubble: { backgroundColor: '#0F766E', alignSelf: 'flex-end' },
  botText: { color: '#171715', fontSize: 13.5 },
  userText: { color: '#FFFFFF', fontSize: 13.5 },
  chatRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  chatInput: { flex: 1, borderWidth: 1, borderColor: '#E5E1D8', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#FAF9F6' },
  sendBtn: { backgroundColor: '#0F766E', paddingHorizontal: 16, justifyContent: 'center', borderRadius: 10 },
  sendText: { color: '#FFFFFF', fontWeight: '600' },
  permRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderColor: '#EEECE6' },
  errorBox: { backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12, gap: 8 },
  errorText: { color: '#991B1B', fontSize: 12.5 },
  urlInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E1D8', borderRadius: 8, padding: 8 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: '#E5E1D8', backgroundColor: '#FFFFFF' },
  tabBtn: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabText: { fontSize: 13, color: '#78736A', fontWeight: '500' },
  tabActive: { color: '#0F766E', fontWeight: '700' },
});
