const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const imageAccept = photoTypes.join(',');
const documentName = /\.(pdf|docx|xlsx|txt|csv)$/i;

export function prepareAttachments(files: File[], counts: { photo: number; document: number }, allowPhotos: boolean) {
  const available = { photo: 3 - counts.photo, document: 3 - counts.document };
  const accepted: { file: File; kind: 'photo' | 'document' }[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const kind = photoTypes.includes(file.type) ? 'photo' : documentName.test(file.name) ? 'document' : undefined;
    let reason: string | undefined;
    if (!kind) reason = 'Use PDF, DOCX, XLSX, TXT, CSV, JPEG, PNG or WebP.';
    else if (kind === 'photo' && !allowPhotos) reason = 'Photo attachments are unavailable for this account or environment.';
    else if (!file.size || file.size > (kind === 'photo' ? 10 : 5) * 1024 * 1024) reason = `Choose a nonempty ${kind} up to ${kind === 'photo' ? 10 : 5} MB.`;
    else if (!available[kind]) reason = `Attach up to three ${kind}s per message.`;
    if (reason) errors.push(`${file.name || 'Pasted image'}: ${reason}`);
    else if (kind) {
      available[kind]--;
      accepted.push({ file, kind });
    }
  }
  return { accepted, errors };
}

export function pastedImages(data: Pick<DataTransfer, 'items' | 'files'>) {
  const files = Array.from(data.files).filter((file) => file.type.startsWith('image/'));
  return files.length ? files : Array.from(data.items).flatMap((item) => {
    const file = item.kind === 'file' && item.type.startsWith('image/') ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}
