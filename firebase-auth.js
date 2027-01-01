/**
 * Firebase Auth + Firestore 멀티플레이 공통 서비스
 * 아이디+비밀번호 영구 계정, 친구 코드, 친구 관계, 초대장, 실시간 방
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// 브라우저 영구 세션 유지 (자동 로그인)
setPersistence(auth, browserLocalPersistence).catch(() => {});

const SAVED_ID_KEY = 'mathgames_saved_username';
const profileCache = new Map();

export function toSyntheticEmail(username) {
  return `${username.trim().toLowerCase()}@mathgames.local`;
}

export function normalizeUsername(raw) {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

export function getSavedUsername() {
  try { return localStorage.getItem(SAVED_ID_KEY) || ''; } catch { return ''; }
}

export function setSavedUsername(username, remember) {
  try {
    if (remember && username) localStorage.setItem(SAVED_ID_KEY, username);
    else localStorage.removeItem(SAVED_ID_KEY);
  } catch {}
}

function makeFriendCode(username) {
  const clean = username.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prefix = (clean || 'PLAY').slice(0, 4);
  const num = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `${prefix}#${num}`;
}

export function watchAuth(cb) {
  return onAuthStateChanged(auth, cb);
}

export async function getUserProfile(uid, force = false) {
  if (!uid) return null;
  if (!force && profileCache.has(uid)) return profileCache.get(uid);
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const data = { id: snap.id, ...snap.data() };
  profileCache.set(uid, data);
  return data;
}

export async function registerAccount(rawUsername, password, rawNickname) {
  const username = normalizeUsername(rawUsername);
  if (username.length < 3 || username.length > 16) {
    throw new Error('아이디는 영문/숫자/_ 3~16자');
  }
  if (!password || password.length < 6) {
    throw new Error('비밀번호는 6자 이상');
  }
  const nickname = (rawNickname || '').trim() || username;

  const cred = await createUserWithEmailAndPassword(auth, toSyntheticEmail(username), password);
  const friendCode = makeFriendCode(username);
  const profile = {
    username,
    nickname,
    friendCode,
    wins: 0,
    losses: 0,
    draws: 0,
    online: true,
    createdAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  };
  await setDoc(doc(db, 'users', cred.user.uid), profile);
  const full = { id: cred.user.uid, ...profile };
  profileCache.set(cred.user.uid, full);
  return full;
}

export async function loginAccount(rawUsername, password, remember) {
  const username = normalizeUsername(rawUsername);
  if (!username || !password) {
    throw new Error('아이디와 비밀번호 입력');
  }
  const cred = await signInWithEmailAndPassword(auth, toSyntheticEmail(username), password);
  setSavedUsername(username, remember);
  await updateDoc(doc(db, 'users', cred.user.uid), {
    online: true,
    lastSeen: serverTimestamp(),
  }).catch(() => {});
  return getUserProfile(cred.user.uid, true);
}

export async function logoutAccount() {
  const user = auth.currentUser;
  if (user) {
    await updateDoc(doc(db, 'users', user.uid), {
      online: false,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  }
  await signOut(auth);
}

export async function setUserPresence(uid, online) {
  if (!uid) return;
  await updateDoc(doc(db, 'users', uid), {
    online: Boolean(online),
    lastSeen: serverTimestamp(),
  }).catch(() => {});
}

export function friendshipDocId(uidA, uidB) {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export async function findUserByFriendCode(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;
  const q = query(collection(db, 'users'), where('friendCode', '==', code));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

export async function sendFriendRequest(myUid, targetUid) {
  if (myUid === targetUid) throw new Error('본인 추가 불가');
  const id = friendshipDocId(myUid, targetUid);
  const ref = doc(db, 'friendships', id);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const st = existing.data().status;
    throw new Error(st === 'accepted' ? '이미 친구 상태' : '이미 요청 존재');
  }
  await setDoc(ref, {
    requesterId: myUid,
    addresseeId: targetUid,
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

export async function acceptFriendRequest(docId) {
  await updateDoc(doc(db, 'friendships', docId), { status: 'accepted' });
}

export async function removeFriendship(docId) {
  await deleteDoc(doc(db, 'friendships', docId));
}

export function subscribeFriendships(myUid, cb) {
  const qReq = query(collection(db, 'friendships'), where('requesterId', '==', myUid));
  const qAdd = query(collection(db, 'friendships'), where('addresseeId', '==', myUid));
  const map = new Map();
  let reqDocs = [];
  let addDocs = [];

  function emit() {
    map.clear();
    for (const d of reqDocs) map.set(d.id, { id: d.id, ...d.data() });
    for (const d of addDocs) map.set(d.id, { id: d.id, ...d.data() });
    cb(Array.from(map.values()));
  }

  const unsub1 = onSnapshot(qReq, (snap) => { reqDocs = snap.docs; emit(); });
  const unsub2 = onSnapshot(qAdd, (snap) => { addDocs = snap.docs; emit(); });
  return () => { unsub1(); unsub2(); };
}

// 멀티플레이 방 생성 및 초대 발송 (orderMode: 'first' | 'second' | 'random', stateJson 직렬화)
export async function createRoomAndInvite(
  myProfile,
  friendUid,
  gameKey,
  gameTitle,
  href,
  initialState,
  orderMode = 'random',
  pendingSize = null
) {
  let firstTurnId = myProfile.id;
  if (orderMode === 'second') {
    firstTurnId = friendUid;
  } else if (orderMode === 'random') {
    firstTurnId = Math.random() < 0.5 ? myProfile.id : friendUid;
  }

  const roomData = {
    gameKey,
    orderMode,
    phase: 'setup',
    voteP1: null,
    voteP2: null,
    p1Left: false,
    p2Left: false,
    p1Id: myProfile.id,
    p2Id: friendUid,
    p1Name: myProfile.nickname || myProfile.username,
    p2Name: '',
    firstTurnId,
    stateJson: JSON.stringify(initialState || {}),
    turnId: firstTurnId,
    winnerId: null,
    status: 'playing',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (pendingSize !== null && pendingSize !== undefined) {
    roomData.pendingSize = pendingSize;
  }

  const roomRef = await addDoc(collection(db, 'rooms'), roomData);

  const inviteRef = await addDoc(collection(db, 'invites'), {
    fromId: myProfile.id,
    fromName: myProfile.nickname || myProfile.username,
    toId: friendUid,
    gameKey,
    gameTitle,
    href,
    roomId: roomRef.id,
    status: 'pending',
    createdAt: serverTimestamp(),
  });

  return { roomId: roomRef.id, inviteId: inviteRef.id };
}

export function parseRoomState(room) {
  if (!room) return {};
  if (typeof room.stateJson === 'string') {
    try { return JSON.parse(room.stateJson); } catch { return {}; }
  }
  return room.state || {};
}

export function subscribeIncomingInvites(myUid, cb) {
  const q = query(
    collection(db, 'invites'),
    where('toId', '==', myUid),
    where('status', '==', 'pending')
  );
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function respondInvite(inviteId, accept) {
  await updateDoc(doc(db, 'invites', inviteId), {
    status: accept ? 'accepted' : 'declined',
  });
}

export function subscribeRoom(roomId, cb) {
  return onSnapshot(doc(db, 'rooms', roomId), (snap) => {
    if (!snap.exists()) {
      cb(null);
      return;
    }
    cb({ id: snap.id, ...snap.data() });
  });
}

export async function updateRoom(roomId, patch) {
  await updateDoc(doc(db, 'rooms', roomId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function recordMatchResult(uid, result) {
  if (!uid) return;
  const field = result === 'win' ? 'wins' : result === 'loss' ? 'losses' : 'draws';
  await updateDoc(doc(db, 'users', uid), {
    [field]: increment(1),
  }).catch(() => {});
}

// 관리자 판별 (아이디 또는 닉네임 jayden0122)
export function isAdminProfile(profile) {
  if (!profile) return false;
  const u = (profile.username || '').toLowerCase();
  const n = (profile.nickname || '').toLowerCase();
  return u === 'jayden0122' || n === 'jayden0122';
}

// 전체 유저 실시간 구독 (관리자용)
export function subscribeAllUsers(cb) {
  return onSnapshot(collection(db, 'users'), (snap) => {
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    list.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
    cb(list);
  });
}

// 유저 전적 초기화 (관리자용)
export async function resetUserStats(uid) {
  await updateDoc(doc(db, 'users', uid), {
    wins: 0,
    losses: 0,
    draws: 0,
  });
}

// 유저 차단 / 해제 (관리자용)
export async function setUserBanned(uid, banned) {
  await updateDoc(doc(db, 'users', uid), {
    banned: Boolean(banned),
  });
}

// 내 닉네임 변경
export async function updateMyNickname(uid, rawNickname) {
  const nickname = (rawNickname || '').trim();
  if (!nickname || nickname.length > 16) {
    throw new Error('닉네임 1~16자 입력 필요');
  }
  await updateDoc(doc(db, 'users', uid), { nickname });
  return getUserProfile(uid, true);
}

// 내 친구 코드 변경 (중복 검사 포함)
export async function updateMyFriendCode(uid, rawCode) {
  const code = (rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9#_]{3,12}$/.test(code)) {
    throw new Error('영문/숫자/#/_ 3~12자 입력 필요');
  }
  const q = query(collection(db, 'users'), where('friendCode', '==', code));
  const snap = await getDocs(q);
  const taken = snap.docs.some((d) => d.id !== uid);
  if (taken) {
    throw new Error('이미 사용 중인 친구 코드');
  }
  await updateDoc(doc(db, 'users', uid), { friendCode: code });
  return getUserProfile(uid, true);
}

// 내 비밀번호 변경
export async function updateMyPassword(newPassword) {
  const user = auth.currentUser;
  if (!user) throw new Error('로그인 필요');
  if (!newPassword || newPassword.length < 6) {
    throw new Error('새 비밀번호 6자 이상 입력 필요');
  }
  await updatePassword(user, newPassword);
}

// 사이트 전역 설정 (공지 배너 / 점검 모드)
export function subscribeSiteSettings(cb) {
  return onSnapshot(
    doc(db, 'settings', 'site'),
    (snap) => {
      cb(snap.exists() ? snap.data() : { noticeEnabled: false, noticeText: '', maintenance: false, maintenanceText: '' });
    },
    () => {
      cb({ noticeEnabled: false, noticeText: '', maintenance: false, maintenanceText: '' });
    }
  );
}

export async function saveSiteSettings(patch) {
  await setDoc(
    doc(db, 'settings', 'site'),
    { ...patch, updatedAt: serverTimestamp() },
    { merge: true }
  );
}
