import React, { useState, useEffect, useCallback, memo } from 'react';
import {
  View, Text, StyleSheet, FlatList, ScrollView, TouchableOpacity, Modal,
  TextInput, ActivityIndicator, RefreshControl, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, themed } from '../utils/theme';
import {
  getAppContext, getMySessions, getMyClaims, requestApproval, getLogOptions, addManualLog, errorText,
} from '../api/volunteerApi';
import { formatDate } from '../api/attendanceApi';
import DatePickerModal from '../components/DatePickerModal';

// The volunteer's own hours. Punches become sessions on the server; the
// volunteer sends the waiting ones for approval, and only approved hours count
// towards rewards and graduation.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (date) => {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`;
};
const clock = (dt) => (dt ? dt.slice(11, 16) : '');
const hrs = (n) => `${Number(n || 0).toFixed(1).replace(/\.0$/, '')} h`;

// Session status as the volunteer understands it.
const SESSION_STATUS = {
  Pending:  { label: 'Not sent', bg: () => C.divider,    fg: () => C.neutral },
  Claimed:  { label: 'Waiting',  bg: () => C.warnLight,  fg: () => C.warnText },
  Approved: { label: 'Approved', bg: () => C.inLight,    fg: () => C.inText },
  Rejected: { label: 'Rejected', bg: () => C.errorLight, fg: () => C.errorText },
};
const CLAIM_STATUS = {
  'Pending Approval': { bg: () => C.warnLight,  fg: () => C.warnText },
  Approved:           { bg: () => C.inLight,    fg: () => C.inText },
  'Partly Approved':  { bg: () => C.infoLight,  fg: () => C.infoText },
  Rejected:           { bg: () => C.errorLight, fg: () => C.errorText },
};
const SOURCE_LABEL = { 'App Punch': 'Punch', Manual: 'Added by you', Vidyan: 'Vidyan lecture', Kiosk: 'Kiosk', 'Opening Balance': 'Earlier hours' };

const Pill = memo(({ label, bg, fg }) => (
  <View style={[s.pill, { backgroundColor: bg }]}>
    <Text style={[s.pillText, { color: fg }]}>{label}</Text>
  </View>
));

const SessionCard = memo(({ item }) => {
  const st = SESSION_STATUS[item.status] || SESSION_STATUS.Pending;
  return (
    <View style={s.card}>
      <View style={s.cardTop}>
        <Text style={s.cardTitle}>{dayLabel(item.date)}</Text>
        <Pill label={st.label} bg={st.bg()} fg={st.fg()} />
      </View>
      <View style={s.cardRow}>
        <Text style={s.hoursBig}>{hrs(item.hours)}</Text>
        <Text style={s.cardMeta}>
          {item.in_time ? `${clock(item.in_time)} – ${clock(item.out_time)} · ` : ''}{SOURCE_LABEL[item.source] || item.source}
        </Text>
      </View>
      {item.activities_performed ? <Text style={s.cardText} numberOfLines={2}>{item.activities_performed}</Text> : null}
      {item.status === 'Rejected' && item.approver_remark ? (
        <Text style={s.remark}>Reason: {item.approver_remark}</Text>
      ) : null}
    </View>
  );
});

const ClaimCard = memo(({ item }) => {
  const st = CLAIM_STATUS[item.status] || CLAIM_STATUS['Pending Approval'];
  const waiting = item.status === 'Pending Approval';
  return (
    <View style={s.card}>
      <View style={s.cardTop}>
        <Text style={s.cardTitle}>{dayLabel(item.from_date)}{item.to_date !== item.from_date ? ` – ${dayLabel(item.to_date)}` : ''}</Text>
        <Pill label={waiting ? 'Waiting' : item.status} bg={st.bg()} fg={st.fg()} />
      </View>
      <Text style={s.cardMeta}>
        {waiting ? `${hrs(item.total_hours)} sent for approval` : `${hrs(item.approved_hours)} of ${hrs(item.total_hours)} approved`}
      </Text>
    </View>
  );
});

// ── Add work done away from the punch ────────────────────────────────────────

const AddWork = ({ onClose, onSaved, onSessionExpired }) => {
  const [date, setDate]         = useState(formatDate(new Date()));
  const [hours, setHours]       = useState('');
  const [type, setType]         = useState('');
  const [text, setText]         = useState('');
  const [types, setTypes]       = useState([]);
  const [picker, setPicker]     = useState(false);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    getLogOptions().then((o) => setTypes(o.activity_types)).catch(() => {});
  }, []);

  const save = async () => {
    const h = parseFloat(hours);
    if (!(h > 0 && h <= 24)) { setError('Enter the hours you worked, e.g. 2 or 1.5.'); return; }
    if (!text.trim()) { setError('Write what you did, so your coordinator can approve it.'); return; }
    setSaving(true); setError('');
    try {
      await addManualLog({ date, hours: h, activityType: type, activities: text.trim() });
      onSaved();
    } catch (e) {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not save your work.'));
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={onClose} style={s.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={s.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={[s.headerTitle, { flex: 1 }]}>Add work</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.formBody} keyboardShouldPersistTaps="handled">
          <Text style={s.hint}>For work you did without punching, like an online lecture. It goes for approval with your other sessions.</Text>

          <Text style={s.sectionLabel}>Date</Text>
          <TouchableOpacity style={s.input} onPress={() => setPicker(true)} activeOpacity={0.75}>
            <Text style={s.inputText}>{dayLabel(date)}</Text>
          </TouchableOpacity>

          <Text style={s.sectionLabel}>Hours</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. 2"
            placeholderTextColor={C.textMuted}
            keyboardType="decimal-pad"
            value={hours}
            onChangeText={(t) => { setHours(t); setError(''); }}
          />

          {types.length ? (
            <>
              <Text style={s.sectionLabel}>Type of work</Text>
              <View style={s.chipRow}>
                {types.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[s.chip, t === type && s.chipOn]}
                    onPress={() => setType(t === type ? '' : t)}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.chipText, t === type && s.chipTextOn]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          <Text style={s.sectionLabel}>What did you do?</Text>
          <TextInput
            style={[s.input, s.bigInput]}
            placeholder="e.g. Maths lecture for Std 8 on Zoom"
            placeholderTextColor={C.textMuted}
            value={text}
            onChangeText={(t) => { setText(t); setError(''); }}
            multiline
          />

          {error ? <Text style={s.errorText}>{error}</Text> : null}

          <TouchableOpacity style={[s.primaryBtn, saving && s.btnOff]} onPress={save} disabled={saving} activeOpacity={0.85}>
            {saving ? <ActivityIndicator color={C.onBrand} /> : <Text style={s.primaryText}>Save</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
      <DatePickerModal
        visible={picker}
        title="Date of work"
        selectedDate={date}
        onSelect={(d) => { if (d <= formatDate(new Date())) setDate(d); }}
        onClose={() => setPicker(false)}
      />
    </SafeAreaView>
  );
};

// ── Screen ───────────────────────────────────────────────────────────────────

export default function HoursScreen({ onSessionExpired }) {
  const [me, setMe]               = useState(null);
  const [sessions, setSessions]   = useState(null);
  const [claims, setClaims]       = useState([]);
  const [view, setView]           = useState('sessions');
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending]     = useState(false);
  const [notice, setNotice]       = useState('');
  const [error, setError]         = useState('');
  const [adding, setAdding]       = useState(false);

  const load = useCallback(async () => {
    try {
      // The summary call pairs any new punches first, so sessions are current.
      const ctx = await getAppContext();
      const [list, cl] = await Promise.all([getMySessions(), getMyClaims()]);
      setMe(ctx.volunteer); setSessions(list); setClaims(cl); setError('');
    } catch (e) {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not load your hours.'));
    }
  }, [onSessionExpired]);

  useEffect(() => { load(); }, [load]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const send = async () => {
    setSending(true); setError(''); setNotice('');
    try {
      const r = await requestApproval();
      setNotice(`Sent ${hrs(r.total_hours)} (${r.sessions} session${r.sessions === 1 ? '' : 's'}) to your coordinator.`);
      await load();
    } catch (e) {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not send your hours.'));
    } finally {
      setSending(false);
    }
  };

  const goal = me?.graduation_hours || 60;
  const done = Number(me?.total_hours || 0);
  const pct = Math.min(100, Math.round((done / goal) * 100));
  const unsent = me?.unclaimed_sessions || 0;
  const list = view === 'sessions' ? (sessions || []) : view === 'claims' ? claims : (me?.milestones || []);

  const renderItem = ({ item }) => {
    if (view === 'sessions') return <SessionCard item={item} />;
    if (view === 'claims') return <ClaimCard item={item} />;
    return (
      <View style={[s.card, s.rewardRow]}>
        <Ionicons name={item.status === 'Done' ? 'trophy' : 'trophy-outline'} size={22} color={item.status === 'Done' ? C.warn : C.brand} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.cardTitle}>{item.milestone}</Text>
          <Text style={s.cardMeta}>{hrs(item.hours)} · {item.status === 'Done' ? `Received ${dayLabel(item.done_on)}` : 'Due — your coordinator will arrange it'}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.header}>
        <Text style={[s.headerTitle, { flex: 1 }]}>My Hours</Text>
        <TouchableOpacity style={s.newBtn} onPress={() => setAdding(true)} activeOpacity={0.8}>
          <Text style={s.newText}>＋ Add work</Text>
        </TouchableOpacity>
      </View>

      {!me && !error ? (
        <ActivityIndicator color={C.brand} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item, i) => item.name || item.milestone || String(i)}
          renderItem={renderItem}
          contentContainerStyle={s.listBody}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={C.brand} />}
          ListHeaderComponent={(
            <>
              {me ? (
                <View style={s.summary}>
                  <Text style={s.summaryLabel}>Approved hours</Text>
                  <View style={s.summaryRow}>
                    <Text style={s.summaryBig}>{hrs(done)}</Text>
                    <Text style={s.summaryGoal}>of {hrs(goal)} to graduate</Text>
                  </View>
                  <View style={s.bar}><View style={[s.barFill, { width: `${pct}%` }]} /></View>
                  {me.next_milestone ? (
                    <Text style={s.summaryNote}>Next reward: {me.next_milestone.reward} at {hrs(me.next_milestone.hours)}</Text>
                  ) : null}
                  {me.pending_hours ? (
                    <Text style={s.summaryNote}>{hrs(me.pending_hours)} not approved yet</Text>
                  ) : null}
                  <View style={s.summaryFoot}>
                    <Text style={s.summaryMeta}>GR {me.gr_number}{me.coordinator_name ? ` · Coordinator: ${me.coordinator_name}` : ''}</Text>
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={[s.primaryBtn, (!unsent || sending) && s.btnOff]}
                onPress={send}
                disabled={!unsent || sending}
                activeOpacity={0.85}
              >
                {sending
                  ? <ActivityIndicator color={C.onBrand} />
                  : <Text style={s.primaryText}>{unsent ? `Request approval · ${unsent} session${unsent === 1 ? '' : 's'}` : 'Nothing waiting to send'}</Text>}
              </TouchableOpacity>
              {notice ? <Text style={s.notice}>{notice}</Text> : null}
              {error ? <Text style={s.errorText}>{error}</Text> : null}

              <View style={s.segment}>
                {[['sessions', 'Sessions'], ['claims', 'Requests'], ['rewards', 'Rewards']].map(([key, label]) => (
                  <TouchableOpacity key={key} style={[s.segBtn, view === key && s.segBtnOn]} onPress={() => setView(key)} activeOpacity={0.8}>
                    <Text style={[s.segText, view === key && s.segTextOn]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          ListEmptyComponent={me ? (
            <View style={s.empty}>
              <Ionicons name="time-outline" size={40} color={C.textFaint} style={{ marginBottom: 8 }} />
              <Text style={s.emptySub}>
                {view === 'sessions' ? 'Punch in and out on the Punch tab. Each visit shows up here as a session.'
                  : view === 'claims' ? 'When you request approval, it shows up here.'
                  : 'Rewards appear here as your approved hours grow.'}
              </Text>
            </View>
          ) : null}
        />
      )}

      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <AddWork
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); setView('sessions'); load(); }}
          onSessionExpired={onSessionExpired}
        />
      </Modal>
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  root:        { flex: 1, backgroundColor: C.bg },
  header:      { backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: C.heroText },
  backBtn:     { marginRight: 10, paddingRight: 4 },
  backText:    { color: C.heroText, fontSize: 30, lineHeight: 30, fontWeight: '300' },
  newBtn:      { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: C.heroChip, borderRadius: 8 },
  newText:     { color: C.heroText, fontSize: 13, fontWeight: '700' },

  listBody:    { padding: 16, paddingBottom: 32, flexGrow: 1 },
  summary:     { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 16 },
  summaryLabel:{ fontSize: 12, fontWeight: '700', color: C.textSecond, textTransform: 'uppercase', letterSpacing: 0.6 },
  summaryRow:  { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  summaryBig:  { fontSize: 34, fontWeight: '800', color: C.primary, marginRight: 8 },
  summaryGoal: { fontSize: 14, color: C.textMuted },
  bar:         { height: 10, borderRadius: 5, backgroundColor: C.brandLight, marginTop: 12, overflow: 'hidden' },
  barFill:     { height: 10, borderRadius: 5, backgroundColor: C.brand },
  summaryNote: { fontSize: 13, color: C.textSecond, marginTop: 10 },
  summaryFoot: { borderTopWidth: 1, borderTopColor: C.divider, marginTop: 12, paddingTop: 10 },
  summaryMeta: { fontSize: 12, color: C.textMuted },

  primaryBtn:  { backgroundColor: C.brand, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  primaryText: { color: C.onBrand, fontSize: 15, fontWeight: '700' },
  btnOff:      { opacity: 0.45 },
  notice:      { color: C.inText, backgroundColor: C.inLight, borderRadius: 8, padding: 10, fontSize: 13, marginTop: 10 },
  errorText:   { color: C.errorText, backgroundColor: C.errorLight, borderRadius: 8, padding: 10, fontSize: 13, marginTop: 10 },

  segment:     { flexDirection: 'row', marginTop: 18, marginBottom: 12, backgroundColor: C.card, borderRadius: 10, padding: 3, borderWidth: 1, borderColor: C.border },
  segBtn:      { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  segBtnOn:    { backgroundColor: C.brand },
  segText:     { fontSize: 13, fontWeight: '600', color: C.textSecond },
  segTextOn:   { color: C.onBrand },

  card:        { backgroundColor: C.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  cardTop:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  cardTitle:   { fontSize: 15, fontWeight: '700', color: C.textPrimary },
  cardRow:     { flexDirection: 'row', alignItems: 'baseline' },
  hoursBig:    { fontSize: 18, fontWeight: '800', color: C.primary, marginRight: 10 },
  cardMeta:    { fontSize: 12, color: C.textMuted, flexShrink: 1 },
  cardText:    { fontSize: 13, color: C.textSecond, marginTop: 6, lineHeight: 19 },
  remark:      { fontSize: 12, color: C.errorText, marginTop: 6 },
  rewardRow:   { flexDirection: 'row', alignItems: 'center' },
  pill:        { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  pillText:    { fontSize: 11, fontWeight: '700' },

  empty:       { alignItems: 'center', marginTop: 30, paddingHorizontal: 30 },
  emptySub:    { fontSize: 13, color: C.textMuted, textAlign: 'center', lineHeight: 19 },

  formBody:    { padding: 16, paddingBottom: 40 },
  hint:        { fontSize: 13, color: C.textSecond, lineHeight: 19 },
  sectionLabel:{ fontSize: 12, fontWeight: '700', color: C.textSecond, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 20, marginBottom: 8 },
  input:       { backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, color: C.textPrimary },
  inputText:   { fontSize: 15, color: C.textPrimary },
  bigInput:    { minHeight: 100, textAlignVertical: 'top' },
  chipRow:     { flexDirection: 'row', flexWrap: 'wrap' },
  chip:        { borderWidth: 1.5, borderColor: C.border, backgroundColor: C.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginRight: 8, marginBottom: 8 },
  chipOn:      { borderColor: C.brand, backgroundColor: C.brandLight },
  chipText:    { fontSize: 13, color: C.textPrimary },
  chipTextOn:  { fontWeight: '700', color: C.primary },
}));
