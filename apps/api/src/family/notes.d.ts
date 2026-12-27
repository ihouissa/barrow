// Types for notes.js. The shape in words is in notes.md.
export const FORMAT: string
export const VERSION: number
export const MB: number
export const LIMITS: { file: number; notes: number; photos: number; photo: number; sound: number; pixels: number; text: number; name: number }
export const TYPES: { photo: string[]; sound: string[] }
export type NoteFrom = { app: string; kind: 'note' | 'point' | 'issue' | 'problem'; id: string }
export type SharedNote = { from: NoteFrom; title?: string; text?: string; voice?: { words?: string; checked?: boolean; seconds?: number | null; sound?: string | null } | null; place?: string; site?: string; person?: string; employer?: string; day: string; urgent?: boolean; photos?: string[] }
export type ReadNote = Required<Omit<SharedNote, 'voice'>> & { voice: { words: string; checked: boolean; seconds: number | null; sound: string | null } | null }
export type NoteProblem = { code: 'big' | 'kind' | 'newer' | 'broken' | 'empty' | 'many' | 'media'; text: string }
export function noteKey(n: { from: NoteFrom }): string
export function noteName(n: { title?: string; text?: string; voice?: { words?: string } | null }, max?: number): string
export function toBase64(bytes: Uint8Array): string
export function fromBase64(text: string): Uint8Array | null
export function look(bytes: Uint8Array): { type: string; w?: number; h?: number } | null
export function writeNotes(o: { app: string; made: string; notes: SharedNote[]; files: { id: string; type: string; bytes: Uint8Array }[] }): string
export function readNotes(text: unknown): { app: string; made: string; notes: ReadNote[]; files: Map<string, { type: string; bytes: Uint8Array }>; problem?: undefined } | { problem: NoteProblem; notes?: undefined; files?: undefined }
