import { sendToWhatsApp, whatsappLink, whatsappRoute } from './whatsappSend'

const file = { name: 'card.png', type: 'image/png' }
const text = 'Multi-sport\nWednesday 9 December · 16:00–18:00'

afterEach(() => { delete window.ClipboardItem })

test('the link carries the details', () => {
  expect(whatsappLink(text)).toBe(`https://wa.me/?text=${encodeURIComponent(text)}`)
})

test('uses the share sheet with picture and caption where files can be shared', async () => {
  const nav = { share: jest.fn().mockResolvedValue(), canShare: jest.fn(() => true) }
  const open = jest.fn()
  expect(whatsappRoute(file, text, nav)).toBe('share')
  await expect(sendToWhatsApp({ file, text, nav, open })).resolves.toBe('shared')
  expect(nav.share).toHaveBeenCalledWith({ files: [file], text })
  expect(open).not.toHaveBeenCalled()
})

test('closing the share sheet does nothing else', async () => {
  const nav = { share: jest.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })), canShare: () => true }
  const open = jest.fn()
  await expect(sendToWhatsApp({ file, text, nav, open })).resolves.toBe('cancelled')
  expect(open).not.toHaveBeenCalled()
})

test('without file sharing: copies the picture, then opens WhatsApp with the details', async () => {
  const order = []
  window.ClipboardItem = function ClipboardItem(items) { this.items = items }
  const nav = { canShare: () => false, share: jest.fn(), clipboard: { write: jest.fn(items => { order.push('copy'); return Promise.resolve(items) }) } }
  const open = jest.fn(() => order.push('open'))
  await expect(sendToWhatsApp({ file, text, nav, open })).resolves.toBe('pasted')
  expect(order).toEqual(['copy', 'open'])
  expect(nav.clipboard.write.mock.calls[0][0][0].items).toEqual({ 'image/png': file })
  expect(open).toHaveBeenCalledWith(whatsappLink(text))
})

test('when the picture cannot be copied, WhatsApp still opens with the details', async () => {
  window.ClipboardItem = function ClipboardItem() {}
  const nav = { clipboard: { write: jest.fn().mockRejectedValue(new Error('denied')) } }
  const open = jest.fn()
  await expect(sendToWhatsApp({ file, text, nav, open })).resolves.toBe('text')
  expect(open).toHaveBeenCalledWith(whatsappLink(text))
})

test('no picture yet or no clipboard: details only', async () => {
  const open = jest.fn()
  expect(whatsappRoute(null, text, {})).toBe('text')
  await expect(sendToWhatsApp({ file, text, nav: {}, open })).resolves.toBe('text')
  expect(open).toHaveBeenCalledWith(whatsappLink(text))
})
