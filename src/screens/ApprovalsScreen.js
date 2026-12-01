import React, { useState, useEffect, useCallback, memo } from 'react';
import {
  View, Text, StyleSheet, FlatList, ScrollView, TouchableOpacity, Modal,
  TextInput, ActivityIndicator, RefreshControl, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, themed } from '../utils/theme';
import { getPendingClaims, getClaim, decideClaim, errorText } from '../api/volunteerApi';

// Volunteer hours waiting for the coordinator or the CEO. Every session starts
// as approved; the approver rejects the ones that don't hold up, with a reason
// the volunteer will see.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (date) => {
  if (!date) return '';
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
};
const clock = (dt) => (dt ? dt.slice(11, 16) : '');
const hrs = (n) => `${Number(n || 0).toFixed(1).replace(/\.0$/, '')} h`;
const SOURCE_LABEL = { 'App Punch': 'Punch', Manual: 'Added by volunteer', Vidyan: 'Vidyan lecture', Kiosk: 'Kiosk' };
const RAISED_BY = { Volunteer: 'Requested by the volunteer', 'Month End': 'Raised at month end', Coordinator: 'Raised by coordinator' };

const ClaimCard = memo(({ item, onPress }) => (
  <TouchableOpacity style={s.card} onPress={() => onPress(item)} activeOpacity={0.8}>
    <View style={s.cardTop}>
      <Text style={s.cardTitle} numberOfLines={1}>{item.volunteer_name}</Text>
      <Text style={s.hoursBig}>{hrs(item.total_hours)}</Text>
    </View>
    <Text style={s.cardMeta}>
      GR {item.volunteer} · {dayLabel(item.from_date)}{item.to_date !== item.from_date ? ` – ${dayLabel(item.to_date)}` : ''}
    </Text>
    <Text style={s.cardMeta}>{RAISED_BY[item.raised_by] || item.raised_by}</Text>
  </TouchableOpacity>
));

// ── One claim ────────────────────────────────────────────────────────────────

const ClaimDetail = ({ claimName, onClose, onDone, onSessionExpired }) => {
  const [claim, setClaim]       = useState(null);
  const [rejected, setRejected] = useState({});   // row name -> remark
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    setClaim(null); setRejected({}); setError('');
    getClaim(claimName).then(setClaim).catch((e) => {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not load this request.'));
    });
  }, [claimName, onSessionExpired]);

  const toggle = (row) => setRejected((r) => {
    const next = { ...r };
    if (row in next) delete next[row]; else next[row] = '';
    return next;
  });

  const approvedHours = (claim?.sessions || []).filter((x) => !(x.name in rejected)).reduce((t, x) => t + Number(x.hours || 0), 0);
  const nRejected = Object.keys(rejected).length;

  const submit = async () => {
    if (Object.values(rejected).some((r) => !r.trim())) {
      setError('Give a reason for each rejected session. The volunteer will see it.');
      return;
    }
    setSaving(true); setError('');
    try {
      await decideClaim(claimName, Object.entries(rejected).map(([row, remark]) => ({ row, decision: 'Reject', remark: remark.trim() })));
      onDone();
    } catch (e) {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not save your decision.'));
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={onClose} style={s.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={s.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={[s.headerTitle, { flex: 1 }]} numberOfLines={1}>{claim ? claim.volunteer_name : 'Request'}</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.detailBody} keyboardShouldPersistTaps="handled">
          {!claim && !error ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
          {claim ? (
            <>
              <Text style={s.hint}>All sessions are approved unless you tap Reject. Rejected hours go back to the volunteer with your reason.</Text>
              {claim.sessions.map((row) => {
                const isRejected = row.name in rejected;
                return (
                  <View key={row.name} style={[s.card, isRejected && s.cardRejected]}>
                    <View style={s.cardTop}>
                      <Text style={s.cardTitle}>{dayLabel(row.date)}</Text>
                      <Text style={[s.hoursBig, isRejected && s.struck]}>{hrs(row.hours)}</Text>
                    </View>
                    <Text style={s.cardMeta}>
                      {row.in_time ? `${clock(row.in_time)} – ${clock(row.out_time)} · ` : ''}{SOURCE_LABEL[row.source] || row.source}{row.activity_type ? ` · ${row.activity_type}` : ''}
                    </Text>
                    {row.activities_performed ? <Text style={s.cardText}>{row.activities_performed}</Text> : null}
                    <TouchableOpacity style={[s.toggle, isRejected && s.toggleOn]} onPress={() => toggle(row.name)} activeOpacity={0.8}>
                      <Ionicons name={isRejected ? 'close-circle' : 'checkmark-circle'} size={18} color={isRejected ? C.error : C.brand} />
                      <Text style={[s.toggleText, { color: isRejected ? C.error : C.primary }]}>
                        {isRejected ? 'Rejected · tap to approve' : 'Approved · tap to reject'}
                      </Text>
                    </TouchableOpacity>
                    {isRejected ? (
                      <TextInput
                        style={s.remarkInput}
                        placeholder="Reason (the volunteer will see this)"
                        placeholderTextColor={C.textMuted}
                        value={rejected[row.name]}
                        onChangeText={(t) => setRejected((r) => ({ ...r, [row.name]: t }))}
                      />
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : null}
          {error ? <Text style={s.errorText}>{error}</Text> : null}
        </ScrollView>
        {claim ? (
          <View style={s.footer}>
            <TouchableOpacity style={[s.primaryBtn, saving && s.btnOff]} onPress={submit} disabled={saving} activeOpacity={0.85}>
              {saving ? <ActivityIndicator color={C.onBrand} /> : (
                <Text style={s.primaryText}>
                  {nRejected === claim.sessions.length ? 'Reject all' : `Approve ${hrs(approvedHours)}${nRejected ? ` · reject ${nRejected}` : ''}`}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

// ── Screen ───────────────────────────────────────────────────────────────────

export default function ApprovalsScreen({ onSessionExpired, onCountChange }) {
  const [claims, setClaims]       = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]         = useState('');
  const [open, setOpen]           = useState(null);
  const [notice, setNotice]       = useState('');

  const load = useCallback(async () => {
    try {
      const list = await getPendingClaims();
      setClaims(list); setError('');
      onCountChange?.(list.length);
    } catch (e) {
      if (e.sessionExpired) onSessionExpired?.();
      setError(errorText(e, 'Could not load requests.'));
    }
  }, [onSessionExpired, onCountChange]);

  useEffect(() => { load(); }, [load]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleOpen = useCallback((c) => { setNotice(''); setOpen(c); }, []);
  const handleDone = useCallback(() => {
    setNotice(`Saved. ${open?.volunteer_name}'s hours are updated.`);
    setOpen(null);
    load();
  }, [open, load]);

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.header}>
        <Text style={[s.headerTitle, { flex: 1 }]}>Approvals</Text>
      </View>
      {!claims && !error ? (
        <ActivityIndicator color={C.brand} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={claims || []}
          keyExtractor={(c) => c.name}
          renderItem={({ item }) => <ClaimCard item={item} onPress={handleOpen} />}
          contentContainerStyle={s.listBody}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={C.brand} />}
          ListHeaderComponent={(
            <>
              {notice ? <Text style={s.notice}>{notice}</Text> : null}
              {error ? <Text style={s.errorText}>{error}</Text> : null}
              {claims?.length ? <Text style={s.sectionLabel}>Volunteer hours waiting · {claims.length}</Text> : null}
            </>
          )}
          ListEmptyComponent={claims ? (
            <View style={s.empty}>
              <Ionicons name="checkmark-done-circle-outline" size={44} color={C.textFaint} style={{ marginBottom: 10 }} />
              <Text style={s.emptyTitle}>All caught up</Text>
              <Text style={s.emptySub}>When a volunteer requests approval for their hours, it shows up here.</Text>
            </View>
          ) : null}
        />
      )}
      <Modal visible={!!open} animationType="slide" onRequestClose={() => setOpen(null)}>
        {open ? (
          <ClaimDetail claimName={open.name} onClose={() => setOpen(null)} onDone={handleDone} onSessionExpired={onSessionExpired} />
        ) : null}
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

  listBody:    { padding: 16, paddingBottom: 32, flexGrow: 1 },
  sectionLabel:{ fontSize: 12, fontWeight: '700', color: C.textSecond, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
  card:        { backgroundColor: C.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  cardRejected:{ borderColor: C.error, backgroundColor: C.errorLight },
  cardTop:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  cardTitle:   { fontSize: 15, fontWeight: '700', color: C.textPrimary, flex: 1, marginRight: 8 },
  hoursBig:    { fontSize: 18, fontWeight: '800', color: C.primary },
  struck:      { textDecorationLine: 'line-through', color: C.textMuted },
  cardMeta:    { fontSize: 12, color: C.textMuted, marginTop: 2 },
  cardText:    { fontSize: 13, color: C.textSecond, marginTop: 6, lineHeight: 19 },

  toggle:      { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: C.brandLight, alignSelf: 'flex-start' },
  toggleOn:    { backgroundColor: C.card },
  toggleText:  { fontSize: 13, fontWeight: '700', marginLeft: 6 },
  remarkInput: { backgroundColor: C.card, borderRadius: 8, borderWidth: 1, borderColor: C.error, paddingHorizontal: 10, paddingVertical: 9, fontSize: 14, color: C.textPrimary, marginTop: 8 },

  detailBody:  { padding: 16, paddingBottom: 24 },
  hint:        { fontSize: 13, color: C.textSecond, lineHeight: 19, marginBottom: 12 },
  footer:      { padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.card },
  primaryBtn:  { backgroundColor: C.brand, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: C.onBrand, fontSize: 15, fontWeight: '700' },
  btnOff:      { opacity: 0.45 },
  notice:      { color: C.inText, backgroundColor: C.inLight, borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 12 },
  errorText:   { color: C.errorText, backgroundColor: C.errorLight, borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 12 },

  empty:       { alignItems: 'center', marginTop: 60, paddingHorizontal: 30 },
  emptyTitle:  { fontSize: 16, fontWeight: '700', color: C.textPrimary, marginBottom: 6 },
  emptySub:    { fontSize: 13, color: C.textMuted, textAlign: 'center', lineHeight: 19 },
}));
