// Owner-only repository; imported by the private profile in phase 02.
import * as firestore from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
const { collection, doc, onSnapshot, query, orderBy, serverTimestamp } = firestore;
import { auth, db, firebaseReady } from "./firebase-client.js";
import { normalizeRelation, relationId, MAX_LINKS_PER_NOTE } from "./research-notes-atlas-model.js";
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
function activeProject(snapshot) {
  return snapshot.exists() && snapshot.data().deleting !== true;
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
    if (!activeProject(project) || !work.exists()) throw new Error("missing-project-or-work");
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
    if (!activeProject(project) || !existing.exists()) throw new Error("missing-project-or-note");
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
    if (!activeProject(project) || !note.exists()) throw new Error("missing-project-or-note");
    const links=await Promise.all(linkIds(note.data()).map(id=>tx.get(doc(db,...path,"noteLinks",id))));
    const neighbors=new Map();
    for(const l of links){
      if(!l.exists())continue;
      const d=l.data(),other=d.fromId===noteId?d.toId:d.toId===noteId?d.fromId:null;
      if(other&&!neighbors.has(other))neighbors.set(other,await tx.get(refFor(path,other)));
    }
    for(const l of links){
      if(!l.exists())continue;
      const d=l.data(),other=d.fromId===noteId?d.toId:d.toId===noteId?d.fromId:null;
      if(!other)continue;
      const neighbor=neighbors.get(other);
      if(neighbor?.exists())tx.update(neighbor.ref,{linkIds:linkIds(neighbor.data()).filter(id=>id!==l.id)});
      tx.delete(l.ref);
    }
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
    if(!activeProject(project)||!note.exists())throw new Error("missing-project-or-note");
    tx.set(doc(db,...path,"noteBoards",id),{...position,updatedAt:serverTimestamp()});
  });
}

function linkIds(note){return Array.isArray(note?.linkIds)?[...new Set(note.linkIds.map(noteDocumentId))]:[];}
export function subscribeResearchLinks(uid,projectId,onChange,onError=()=>{}){
  const path=scope(uid,projectId);let active=true;
  const unsubscribe=onSnapshot(collection(db,...path,"noteLinks"),snapshot=>{
    if(!active||auth?.currentUser?.uid!==uid||auth.currentUser.emailVerified!==true)return;
    const links=[];
    for(const item of snapshot.docs){try{const link=normalizeRelation(item.data());if(link.id===item.id)links.push(link);}catch{}}
    onChange(links);
  },error=>{if(active&&auth?.currentUser?.uid===uid)onError(error);});
  return ()=>{active=false;unsubscribe();};
}
export async function saveResearchLink(uid,projectId,input){
  const path=scope(uid,projectId),link=normalizeRelation(input);
  await firestore.runTransaction(db,async tx=>{
    requireOwner(uid);
    const project=await tx.get(doc(db,...path));
    const from=await tx.get(refFor(path,link.fromId)),to=await tx.get(refFor(path,link.toId));
    if(!activeProject(project)||!from.exists()||!to.exists())throw new Error("missing-project-or-note");
    if(from.data().includeInAtlas===false||to.data().includeInAtlas===false)throw new Error("note-excluded");
    const a=[...new Set([...linkIds(from.data()),link.id])],b=[...new Set([...linkIds(to.data()),link.id])];
    if(a.length>MAX_LINKS_PER_NOTE||b.length>MAX_LINKS_PER_NOTE)throw new Error("relation-limit");
    tx.set(doc(db,...path,"noteLinks",link.id),{...link,updatedAt:serverTimestamp()});
    tx.update(from.ref,{linkIds:a});tx.update(to.ref,{linkIds:b});
  });
}
export async function deleteResearchLink(uid,projectId,fromId,toId){
  const path=scope(uid,projectId),id=relationId(fromId,toId);
  await firestore.runTransaction(db,async tx=>{
    requireOwner(uid);
    const project=await tx.get(doc(db,...path));
    const link=await tx.get(doc(db,...path,"noteLinks",id));
    const from=await tx.get(refFor(path,fromId)),to=await tx.get(refFor(path,toId));
    if(!activeProject(project)||!link.exists())throw new Error("missing-project-or-link");
    if(from.exists())tx.update(from.ref,{linkIds:linkIds(from.data()).filter(x=>x!==id)});
    if(to.exists())tx.update(to.ref,{linkIds:linkIds(to.data()).filter(x=>x!==id)});
    tx.delete(link.ref);
  });
}
