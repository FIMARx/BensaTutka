import { useState, type ChangeEvent } from 'react';
import { CanvasBlockedError, makeAvatarImage } from '../engine/avatarImage';
import type { Language } from '../i18n/translations';

/** For a file input that changes the profile photo. `save` tells the user itself if saving fails. */
export function useAvatarPicker(save: (image: Blob) => Promise<void>, lang: Language) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await save(await makeAvatarImage(file));
    } catch (err) {
      if (err instanceof CanvasBlockedError) {
        setError(
          lang === 'fi'
            ? 'Selaimesi estää kuvan pienentämisen yksityisyyssyistä. Salli sivustolle canvas-tietojen käyttö osoitepalkin kuvakkeesta ja yritä uudelleen.'
            : 'Your browser blocks resizing the photo to protect your privacy. Allow canvas data for this site from the icon in the address bar and try again.'
        );
      } else {
        setError(
          lang === 'fi'
            ? 'Tiedostoa ei voitu avata kuvana. Kokeile JPEG- tai PNG-kuvaa.'
            : 'This file could not be opened as a picture. Try a JPEG or PNG.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, pick };
}
