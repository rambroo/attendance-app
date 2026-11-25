import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from './apiClient';

// Volunteer hours and approvals. The server side is the techniti app's
// volunteer module (techniti.volunteer.api). A site without it simply has no
// volunteers and no approvers, so every caller degrades to "not a volunteer".

const M = '/method/techniti.volunteer.api';
const CONTEXT_KEY = 'volunteer_context';

const NONE = { volunteer: null, can_approve: false, pending_approvals: 0 };

const setCache = (key, data) => AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
const getCache = async (key) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

// Who this user is to the volunteer module: their volunteer summary (or null)
// and whether they approve hours. Decides which tabs the app shows.
// Offline → the last known answer, so the tabs don't vanish without signal.
export const getAppContext = async () => {
  try {
    const r = await apiClient.get(`${M}.get_app_context`);
    const ctx = r.data.message || NONE;
    setCache(CONTEXT_KEY, ctx);
    return ctx;
  } catch (e) {
    if (e.sessionExpired) throw e;
    // 404 / ImportError: this site doesn't have the volunteer module.
    if (e.response) return NONE;
    return (await getCache(CONTEXT_KEY)) || NONE;
  }
};

export const getCachedAppContext = async () => (await getCache(CONTEXT_KEY)) || NONE;

export const clearVolunteerCache = () => AsyncStorage.removeItem(CONTEXT_KEY).catch(() => {});

// ── Volunteer ────────────────────────────────────────────────────────────────

export const getMySessions = async () => {
  const r = await apiClient.get(`${M}.get_my_sessions`, { params: { limit: 100 } });
  return r.data.message || [];
};

export const getMyClaims = async () => {
  const r = await apiClient.get(`${M}.get_my_claims`);
  return r.data.message || [];
};

export const requestApproval = async () => {
  const r = await apiClient.post(`${M}.request_approval`);
  return r.data.message;
};

export const getLogOptions = async () => {
  const r = await apiClient.get(`${M}.get_log_options`);
  return r.data.message || { activity_types: [], locations: [] };
};

// Work done away from the punch, e.g. an online lecture. Waits for approval.
export const addManualLog = async ({ date, hours, activityType, location, activities }) => {
  const r = await apiClient.post(`${M}.add_manual_log`, {
    date,
    hours,
    activity_type: activityType || null,
    location: location || null,
    activities_performed: activities,
  });
  return r.data.message;
};

// Rating of the session just punched out of. Offline → kept on the phone and
// sent by flushFeedbackQueue(); a refusal from the server (e.g. a low rating
// with no reason) is thrown so the form can show it.
const FEEDBACK_QUEUE_KEY = 'volunteer_feedback_queue';

const postFeedback = (f) => apiClient.post(`${M}.submit_session_feedback`, {
  rating: f.stars,
  activity_type: f.activityType || null,
  remarks: f.remarks || null,
  problem: f.problem || null,
  punch_time: f.punchTime || null,
});

export const submitSessionFeedback = async (f) => {
  try {
    const r = await postFeedback(f);
    return r.data.message;
  } catch (e) {
    if (e.response || e.sessionExpired) throw e;
    const queue = (await getCache(FEEDBACK_QUEUE_KEY)) || [];
    await setCache(FEEDBACK_QUEUE_KEY, [...queue, f]);
    return { queued: true };
  }
};

export const flushFeedbackQueue = async () => {
  const queue = (await getCache(FEEDBACK_QUEUE_KEY)) || [];
  if (!queue.length) return;
  const left = [];
  for (const f of queue) {
    try {
      await postFeedback(f);
    } catch (e) {
      if (!e.response) left.push(f);   // still offline: keep it; a server refusal is dropped
    }
  }
  await setCache(FEEDBACK_QUEUE_KEY, left);
};

// ── Approver (coordinator, CEO, or the approver for an activity type) ────────

export const getPendingClaims = async () => {
  const r = await apiClient.get(`${M}.get_pending_claims`);
  return r.data.message || [];
};

export const getClaim = async (name) => {
  const r = await apiClient.get(`${M}.get_claim`, { params: { name } });
  return r.data.message;
};

// decisions: [{ row, decision: 'Reject', remark }]; rows left out are approved.
export const decideClaim = async (name, decisions) => {
  const r = await apiClient.post(`${M}.decide_claim`, { name, decisions: JSON.stringify(decisions) });
  return r.data.message;
};

// The server's message for a failed call (e.g. "There are no sessions waiting
// for approval."), or a fallback.
export const errorText = (e, fallback) => {
  if (!e?.response) return 'No connection. Check your internet and try again.';
  try {
    const msgs = JSON.parse(e.response.data?._server_messages || '[]');
    if (msgs.length) return JSON.parse(msgs[0]).message.replace(/<[^>]+>/g, '');
  } catch { /* fall through */ }
  return fallback;
};
