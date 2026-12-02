import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { C, themed } from '../utils/theme';
import { getLogOptions, submitSessionFeedback, errorText } from '../api/volunteerApi';

// Shown to a volunteer right after they punch out. They confirm the hours
// worked and what they did, and rate the session; submitting sends the hours
// for approval. At or below the threshold they must say what went wrong, and
// the server raises it as an issue for the volunteer team. There is no skip:
// the form replaces the paper log sheet.
const parseTime = (t) => (t ? new Date(String(t).replace(' ', 'T')) : null);
const clock = (d) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
const duration = (mins) => {
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
const hrs = (n) => `${Number(n || 0).toFixed(2).replace(/\.?0+$/, '')} h`;

const SessionFeedbackModal = ({ visible, inTime, punchTime, threshold = 3, onDone }) => {
  const [types, setTypes]       = useState([]);
  const [activity, setActivity] = useState(null);
  const [stars, setStars]       = useState(0);
  const [remarks, setRemarks]   = useState('');
  const [problem, setProblem]   = useState('');
  const [sending, setSending]   = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    if (!visible) return;
    setActivity(null); setStars(0); setRemarks(''); setProblem(''); setError('');
    getLogOptions().then((o) => setTypes(o.activity_types || [])).catch(() => {});
  }, [visible]);

  const low = stars > 0 && stars <= threshold;
  const start = parseTime(inTime), end = parseTime(punchTime);
  const worked = start && end && end > start ? Math.round((end - start) / 60000) : null;

  const send = async () => {
    if (types.length && !activity) { setError('Choose what you did, so the right person approves your hours.'); return; }
    if (!stars) { setError('Tap the stars to rate this session.'); return; }
    if (low && !problem.trim()) { setError('Please tell us what did not go well, so we can fix it.'); return; }
    setSending(true);
    setError('');
    try {
      const r = await submitSessionFeedback({ stars, activityType: activity, remarks, problem: low ? problem : '', punchTime });
      const sent = r.queued
        ? 'Saved. Your hours will be sent for approval when you are back online.'
        : r.sent_hours ? `${hrs(r.sent_hours)} sent for approval.`
        : 'Saved. Your hours will be sent for approval as soon as your punch reaches the office.';
      onDone(low ? `${sent} The volunteer team will look into the problem.` : sent);
    } catch (e) {
      setError(errorText(e, 'Could not send your feedback. Try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => {}}>
      <KeyboardAvoidingView style={S.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={S.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={S.title}>Confirm today's session</Text>
            <Text style={S.sub}>Your hours go for approval when you submit.</Text>

            {worked !== null && (
              <View style={S.hours}>
                <Text style={S.hoursValue}>{duration(worked)}</Text>
                <Text style={S.hoursNote}>{clock(start)} – {clock(end)}</Text>
              </View>
            )}

            {types.length > 0 && (
              <>
                <Text style={S.label}>What did you do? *</Text>
                <View style={S.chips}>
                  {types.map((t) => (
                    <TouchableOpacity key={t} style={[S.chip, activity === t && S.chipOn]} onPress={() => setActivity(t)}>
                      <Text style={[S.chipText, activity === t && S.chipTextOn]}>{t}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <Text style={S.label}>Your rating</Text>
            <View style={S.stars}>
              {[1, 2, 3, 4, 5].map((n) => (
                <TouchableOpacity key={n} onPress={() => setStars(n)} hitSlop={6} accessibilityLabel={`${n} stars`}>
                  <Text style={[S.star, n <= stars && S.starOn]}>★</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={S.label}>Remarks (optional)</Text>
            <TextInput
              style={S.input}
              value={remarks}
              onChangeText={setRemarks}
              placeholder="What did you do today?"
              placeholderTextColor={C.textMuted}
              multiline
            />

            {low && (
              <>
                <View style={S.notice}>
                  <Text style={S.noticeText}>
                    Sorry it was not a good session. Tell us what went wrong and we will raise it as an issue to fix.
                  </Text>
                </View>
                <Text style={S.label}>What did not go well? *</Text>
                <TextInput
                  style={[S.input, { minHeight: 80 }]}
                  value={problem}
                  onChangeText={setProblem}
                  placeholder="For example: not enough food for the number of people"
                  placeholderTextColor={C.textMuted}
                  multiline
                />
              </>
            )}

            {!!error && <Text style={S.error}>{error}</Text>}

            <TouchableOpacity style={[S.button, sending && { opacity: 0.6 }]} onPress={send} disabled={sending}>
              {sending ? <ActivityIndicator color={C.onBrand} /> : <Text style={S.buttonText}>{low ? 'Send hours and raise issue' : 'Confirm and send for approval'}</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const S = themed(() => StyleSheet.create({
  backdrop:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet:     { backgroundColor: C.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, maxHeight: '90%' },
  title:     { fontSize: 20, fontWeight: '800', color: C.textPrimary },
  sub:       { fontSize: 13, color: C.textSecond, marginTop: 4, marginBottom: 8 },
  hours:     { backgroundColor: C.cardAlt, borderRadius: 14, padding: 14, marginTop: 8, alignItems: 'center' },
  hoursValue:{ fontSize: 26, fontWeight: '800', color: C.textPrimary },
  hoursNote: { fontSize: 13, color: C.textSecond, marginTop: 2 },
  label:     { fontSize: 13, fontWeight: '700', color: C.textSecond, marginTop: 16, marginBottom: 8 },
  chips:     { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:      { borderWidth: 1, borderColor: C.border, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 13, backgroundColor: C.cardAlt },
  chipOn:    { backgroundColor: C.brand, borderColor: C.brand },
  chipText:  { fontSize: 13, color: C.textPrimary, fontWeight: '600' },
  chipTextOn:{ color: C.onBrand },
  stars:     { flexDirection: 'row', gap: 10 },
  star:      { fontSize: 40, color: C.tileIdle },
  starOn:    { color: C.warn },
  input:     { borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, minHeight: 56, fontSize: 14, color: C.textPrimary, backgroundColor: C.cardAlt, textAlignVertical: 'top' },
  notice:    { backgroundColor: C.warnLight, borderRadius: 10, padding: 12, marginTop: 16 },
  noticeText:{ color: C.warnText, fontSize: 13, lineHeight: 19 },
  error:     { color: C.error, fontSize: 13, marginTop: 12 },
  button:    { backgroundColor: C.primary, borderRadius: 50, paddingVertical: 15, alignItems: 'center', marginTop: 20 },
  buttonText:{ color: C.onBrand, fontWeight: '800', fontSize: 15 },
}));

export default SessionFeedbackModal;
