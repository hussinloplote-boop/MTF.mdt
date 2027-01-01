const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();
const OWNER_LOGIN = defineSecret('OWNER_LOGIN');
const LEADERS = new Set(['admin','mtf_chief','mtf_deputy_chief']);
function loginAlias(name){let h=2166136261;for(const ch of String(name||'').trim().normalize('NFKC').toLowerCase().replace(/\s+/g,' ')){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return `u${(h>>>0).toString(16)}@mtf-login.invalid`;}

function requireAuth(req){ if(!req.auth) throw new HttpsError('unauthenticated','سجّل الدخول أولاً.'); return req.auth; }
function requireLeader(req){const a=requireAuth(req);if(!LEADERS.has(a.token.role))throw new HttpsError('permission-denied','هذه الصلاحية للقائد ونائبه ومالك الموقع فقط.');return a;}

// Run once for the site owner's own signed-in account. Secret is stored in Functions Secret Manager.
exports.bootstrapOwner = onCall({secrets:[OWNER_LOGIN]}, async (req)=>{
  const auth=requireAuth(req);
  const configuredLogin=String(OWNER_LOGIN.value()||'').trim().toLowerCase();
  const signedInAlias=String(auth.token.email||'').trim().toLowerCase();
  if(!configuredLogin || signedInAlias!==loginAlias(configuredLogin))
    throw new HttpsError('permission-denied','هذا الحساب غير معرّف كمالك الموقع في إعدادات Firebase.');
  const existing=await admin.auth().getUser(auth.uid);
  await admin.auth().setCustomUserClaims(auth.uid,{...(existing.customClaims||{}),role:'admin'});
  await db.doc(`users/${auth.uid}`).set({uid:auth.uid,displayName:existing.displayName||configuredLogin,loginName:configuredLogin,rank:'ADMIN',unit:'SITE OWNER',role:'admin',status:'active',createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
  return {ok:true,role:'admin'};
});

exports.reviewMembership = onCall(async (req)=>{
  const actor=requireLeader(req);
  const uid=String(req.data?.uid||'');
  const decision=String(req.data?.decision||'');
  if(!uid || !['approved','rejected'].includes(decision)) throw new HttpsError('invalid-argument','بيانات الطلب غير مكتملة.');
  const ref=db.doc(`membershipRequests/${uid}`);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists || snap.data().status!=='pending') throw new HttpsError('failed-precondition','الطلب غير موجود أو تمت مراجعته مسبقاً.');
    const request=snap.data();
    if(decision==='rejected'){
      tx.update(ref,{status:'rejected',reviewedBy:actor.uid,reviewedAt:admin.firestore.FieldValue.serverTimestamp()});
    } else {
      const rank=String(req.data?.rank||'PVT');
      const allowedRanks=['PVT','PV2','PFC','SPC','CPL','SGT','SSG','SFC','MSG','1SG','SGM','CSM','2LT','1LT','CPT','MAJ','LTC','COL','BG','MG','LTG','GEN'];
      if(!allowedRanks.includes(rank)) throw new HttpsError('invalid-argument','الرتبة غير معتمدة.');
      tx.set(db.doc(`users/${uid}`),{uid,loginName:request.loginName,displayName:request.displayName,rank,unit:request.unit,role:'member',status:'active',approvedBy:actor.uid,approvedAt:admin.firestore.FieldValue.serverTimestamp()});
      tx.update(ref,{status:'approved',approvedRank:rank,reviewedBy:actor.uid,reviewedAt:admin.firestore.FieldValue.serverTimestamp()});
    }
      tx.set(db.doc(`auditLogs/${db.collection('auditLogs').doc().id}`),{actorUid:actor.uid,actorRole:actor.token.role,action:decision==='approved'?'membership_approved':'membership_rejected',targetUid:uid,createdAt:admin.firestore.FieldValue.serverTimestamp()});
  });
  if(decision==='approved') await admin.auth().setCustomUserClaims(uid,{role:'member'});
  return {ok:true};
});

// Only the owner ADMIN may appoint or remove the two leadership roles.
exports.setLeadershipRole = onCall(async (req)=>{
  const actor=requireAuth(req);
  if(actor.token.role!=='admin') throw new HttpsError('permission-denied','تعيين القائد ونائبه من صلاحية مالك الموقع فقط.');
  const uid=String(req.data?.uid||'');
  const role=String(req.data?.role||'member');
  if(!uid || !['member','mtf_chief','mtf_deputy_chief'].includes(role)) throw new HttpsError('invalid-argument','الدور المطلوب غير صالح.');
  const user=await admin.auth().getUser(uid);
  await admin.auth().setCustomUserClaims(uid,{...(user.customClaims||{}),role});
  await db.doc(`users/${uid}`).set({role,status:'active',roleUpdatedBy:actor.uid,roleUpdatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
  await db.collection('auditLogs').add({actorUid:actor.uid,actorRole:'admin',action:'leadership_role_changed',targetUid:uid,newRole:role,createdAt:admin.firestore.FieldValue.serverTimestamp()});
  return {ok:true,role};
});
