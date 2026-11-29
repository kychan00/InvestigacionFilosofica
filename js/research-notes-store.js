// Owner-only repository; imported by the private profile in phase 02.
import * as firestore from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
const { collection, doc, onSnapshot, query, orderBy, serverTimestamp } = firestore;
import { auth, db, firebaseReady } from "./firebase-client.js";
import { boardPosition } from "./research-notes-board-model.js";
import { noteScope, noteDocumentId, newResearchNote, editResearchNote } from "./research-notes-model.js";

function requireOwner(uid) {
  if (!firebaseReady() || !db) throw new Error("firebase-not-configured");
  if (auth?.currentUser?.uid !== uid || auth.currentUser.emailVerified !== true) {
    throw new Error("verified-owner-required");
  }
}
function scope(uid, projectId) {
  requireOwner(uid);
  return noteScope(uid, projectId);
}
function refFor(path, noteId) {
  return doc(db, ...path, "notes", noteDocumentId(noteId));
}

export function subscribeResearchNotes(uid, projectId, onChange, onError = () => {}) {
  const path = scope(uid, projectId);
  let active = true;
  const unsubscribe = onSnapshot(query(collection(db, ...path, "notes"), orderBy("updatedAt", "desc")),
    snapshot => {
      if (!active || auth?.currentUser?.uid !== uid || auth.currentUser.emailVerified !== true) return;
      onChange(snapshot.docs.map(item => ({...item.data(), id:item.id})));
    },
    error => { if (active && auth?.currentUser?.uid === uid) onError(error); });
  return () => { active = false; unsubscribe(); };
}

export async function createResearchNote(uid, projectId, workId, input) {
  const path = scope(uid, projectId);
  const workRef = doc(db, ...path, "works", noteDocumentId(workId));
  const noteRef = doc(collection(db, ...path, "notes"));
  await firestore.runTransaction(db, async tx => {
    requireOwner(uid);
    const project = await tx.get(doc(db, ...path));
    const work = await tx.get(workRef);
    if (!project.exists() || !work.exists()) throw new Error("missing-project-or-work");
    const data = newResearchNote({...work.data(), id:work.id}, input);
    tx.set(noteRef, {...data, createdAt:serverTimestamp(), updatedAt:serverTimestamp()});
  });
  return noteRef.id;
}

export async function updateResearchNote(uid, projectId, noteId, input) {
  const path = scope(uid, projectId);
  const noteRef = refFor(path, noteId);
  await firestore.runTransaction(db, async tx => {
    requireOwner(uid);
    const project = await tx.get(doc(db, ...path));
    const existing = await tx.get(noteRef);
    if (!project.exists() || !existing.exists()) throw new Error("missing-project-or-note");
    tx.update(noteRef, {...editResearchNote(existing.data(), input), updatedAt:serverTimestamp()});
  });
}

export async function deleteResearchNote(uid, projectId, noteId) {
  const path = scope(uid, projectId);
  await firestore.runTransaction(db, async tx => {
    requireOwner(uid);
    const project = await tx.get(doc(db, ...path));
    const noteRef = refFor(path, noteId);
    const note = await tx.get(noteRef);
    if (!project.exists() || !note.exists()) throw new Error("missing-project-or-note");
    tx.delete(noteRef);
    tx.delete(doc(db,...path,"noteBoards",noteDocumentId(noteId)));
  });
}

export function subscribeResearchBoard(uid,projectId,onChange,onError=()=>{}){
  const path=scope(uid,projectId);
  let active=true;
  const unsubscribe=onSnapshot(collection(db,...path,"noteBoards"),snapshot=>{
    if(!active||auth?.currentUser?.uid!==uid||auth.currentUser.emailVerified!==true)return;
    const positions=new Map();
    for(const item of snapshot.docs){try{positions.set(item.id,boardPosition(item.data()));}catch{}}
    onChange(positions);
  },error=>{if(active&&auth?.currentUser?.uid===uid)onError(error);});
  return ()=>{active=false;unsubscribe();};
}
export async function saveResearchBoardPosition(uid,projectId,noteId,value){
  const path=scope(uid,projectId),id=noteDocumentId(noteId),position=boardPosition(value);
  await firestore.runTransaction(db,async tx=>{
    requireOwner(uid);
    const project=await tx.get(doc(db,...path));
    const note=await tx.get(refFor(path,id));
    if(!project.exists()||!note.exists())throw new Error("missing-project-or-note");
    tx.set(doc(db,...path,"noteBoards",id),{...position,updatedAt:serverTimestamp()});
  });
}
