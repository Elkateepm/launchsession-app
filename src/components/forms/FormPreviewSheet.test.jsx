import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import FormPreviewSheet, { previewLink } from './FormPreviewSheet'

test('the preview opens the real form in preview mode, with a Close button', () => {
  const onClose = jest.fn()
  render(<FormPreviewSheet url="https://app.example/forms/club/f1?s=abc" title="How was it?" onClose={onClose} />)
  expect(screen.getByRole('dialog', { name: 'Preview of How was it?' })).toBeInTheDocument()
  expect(screen.getByTitle('Preview of How was it?')).toHaveAttribute('src', 'https://app.example/forms/club/f1?s=abc&preview=1')
  fireEvent.click(screen.getByRole('button', { name: /Close/ }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

test('Escape closes only the preview', () => {
  const onClose = jest.fn()
  const behind = jest.fn()
  document.addEventListener('keydown', behind)
  render(<FormPreviewSheet url="/forms/club/f1" title="Form" onClose={onClose} />)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(behind).not.toHaveBeenCalled()
  document.removeEventListener('keydown', behind)
})

test('preview links keep what the link already carries', () => {
  expect(previewLink('/forms/a/b')).toBe('/forms/a/b?preview=1')
  expect(previewLink('/forms/a/b?s=1')).toBe('/forms/a/b?s=1&preview=1')
})
