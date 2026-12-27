import { HttpError } from './http';

/** Plain words for an error. Raw API or browser messages never reach the screen. */
export function friendlyError(err: unknown): string {
  if (!(err instanceof HttpError)) return 'No connection to Barrow. Check your signal and try again.';
  switch (err.code) {
    case 'already_requested': return 'You already asked to join this site.';
    case 'already_member': return 'You are already on this site.';
    case 'suspended': return 'Your access to this company is stopped. Talk to the site manager.';
    case 'photo_limit': return 'That is too many photos. The limit is 5.';
    case 'malware_detected': return 'A file was blocked by the virus check.';
    case 'too_short': return 'The recording is empty.';
    case 'too_long': return 'The recording is longer than 3 minutes.';
    case 'unsupported_audio_type':
    case 'invalid_audio': return 'This recording could not be read.';
    case 'say_what_was_done': return 'Say or write what was done.';
    case 'unsupported_image_type':
    case 'invalid_image': return 'Use a JPEG, PNG or WebP photo.';
    case 'file_too_large': return 'The file is too large. A photo can be 10 MB, a video 90 MB.';
    case 'file_limit': return 'A note can hold 5 videos and files.';
    case 'video_too_long': return 'A video can be 3 minutes long at most.';
    case 'video_too_big':
    case 'invalid_video': return 'This video could not be read.';
    case 'unsupported_file_type': return 'Use a photo, a video, or a PDF, Word or Excel file.';
    case 'company_forbidden':
    case 'no_active_membership': return 'You do not have access to this company now.';
    case 'invalid_text': return 'Some characters cannot be saved. Remove them and try again.';
    case 'too_big': return 'These notes are too big for one file. Choose fewer notes, or leave out the sound.';
    case 'no_words_yet': return 'A voice note has no words yet. Wait a moment, or add the sound.';
    case 'already_issue': return 'This note is already an issue.';
    case 'already_closed': return 'Somebody already closed this issue.';
    case 'already_removed': return 'This was sent before and then removed.';
    case 'invalid_owner': return 'That person is not on this site.';
    case 'wrong_place': return 'That area is not on this site any more. Choose another one.';
  }
  if (err.status === 401) return 'You were signed out. Sign in again.';
  if (err.status === 403) return 'You cannot do this here. Ask your supervisor.';
  if (err.status === 404) return 'This is not here any more.';
  if (err.status >= 500) return 'Barrow has a problem. Try again in a moment.';
  return 'Something is not right. Check what you wrote and try again.';
}
