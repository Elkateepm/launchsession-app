// Send the session card to WhatsApp with its picture and its details.
//
// A web page cannot attach a picture to a WhatsApp link, so there are two
// routes, both started inside the tap (phones and Safari only allow a share
// sheet, a new tab or a clipboard write during one):
//  - 'share': the device's share sheet with the picture and the message as
//    its caption. WhatsApp is picked there, then the chat.
//  - 'paste': no share sheet for files (most desktop browsers). The picture
//    goes on the clipboard and WhatsApp opens with the message already typed,
//    so the picture is one paste away.
// The picture is a still PNG: WhatsApp shows a GIF sent this way as a still
// image anyway, and a PNG is far smaller.

export const whatsappLink = text => `https://wa.me/?text=${encodeURIComponent(text)}`

export function whatsappRoute(file, text, nav = window.navigator) {
  if (!file) return 'text'
  try {
    if (nav?.share && nav.canShare?.({ files: [file], text })) return 'share'
  } catch {
    // canShare can throw on odd files; fall through.
  }
  if (nav?.clipboard?.write && typeof window.ClipboardItem === 'function') return 'paste'
  return 'text'
}

// Resolves to what happened: 'shared', 'cancelled', 'pasted' (picture on the
// clipboard, WhatsApp opened), 'text' (WhatsApp opened with the details only).
export async function sendToWhatsApp({ file, text, nav = window.navigator, open = (url) => window.open(url, '_blank', 'noopener,noreferrer') }) {
  const route = whatsappRoute(file, text, nav)
  if (route === 'share') {
    try {
      await nav.share({ files: [file], text })
      return 'shared'
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'
      // The share sheet refused: fall back to WhatsApp with the details.
      open(whatsappLink(text))
      return 'text'
    }
  }
  if (route === 'paste') {
    // Start the clipboard write before opening WhatsApp, while the page
    // still has the focus.
    const copying = nav.clipboard.write([new window.ClipboardItem({ [file.type || 'image/png']: file })])
    open(whatsappLink(text))
    try {
      await copying
      return 'pasted'
    } catch {
      return 'text'
    }
  }
  open(whatsappLink(text))
  return 'text'
}
