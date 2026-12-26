/** Lets the browser download a URL under the given name. */
export const saveFile = (href: string, fileName: string): void => {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

/** The same for data that the page already has. */
export const saveBlob = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  saveFile(url, fileName);
  // the browser reads it after the click
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};
