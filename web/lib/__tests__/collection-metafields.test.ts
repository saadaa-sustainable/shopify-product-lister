import {
  editorForType,
  isImageEditor,
  serializeMetafieldValue,
  parseMetafieldValue,
} from '../collection-metafields'

describe('editorForType', () => {
  it('maps text types', () => {
    expect(editorForType('single_line_text_field')).toBe('text')
    expect(editorForType('multi_line_text_field')).toBe('textarea')
  })
  it('maps image types', () => {
    expect(editorForType('file_reference')).toBe('image')
    expect(editorForType('list.file_reference')).toBe('multi_image')
  })
  it('maps reference types', () => {
    expect(editorForType('page_reference')).toBe('page_ref')
    expect(editorForType('metaobject_reference')).toBe('metaobject_ref')
    expect(editorForType('list.metaobject_reference')).toBe('metaobject_ref_list')
    expect(editorForType('product_reference')).toBe('product_ref')
    expect(editorForType('list.product_reference')).toBe('product_ref_list')
  })
  it('falls back to raw for unknown', () => {
    expect(editorForType('color')).toBe('raw')
  })
})

describe('isImageEditor', () => {
  it('true only for image editors', () => {
    expect(isImageEditor('image')).toBe(true)
    expect(isImageEditor('multi_image')).toBe(true)
    expect(isImageEditor('text')).toBe(false)
  })
})

describe('serializeMetafieldValue', () => {
  it('passes through scalar text and single refs', () => {
    expect(serializeMetafieldValue('single_line_text_field', 'hi')).toBe('hi')
    expect(serializeMetafieldValue('file_reference', 'gid://shopify/MediaImage/1')).toBe('gid://shopify/MediaImage/1')
    expect(serializeMetafieldValue('metaobject_reference', 'gid://shopify/Metaobject/9')).toBe('gid://shopify/Metaobject/9')
  })
  it('JSON-encodes list types from string arrays', () => {
    expect(serializeMetafieldValue('list.file_reference', ['gid://a', 'gid://b'])).toBe('["gid://a","gid://b"]')
    expect(serializeMetafieldValue('list.product_reference', ['gid://p'])).toBe('["gid://p"]')
  })
  it('handles already-stringified lists', () => {
    expect(serializeMetafieldValue('list.file_reference', '["gid://a"]')).toBe('["gid://a"]')
  })
})

describe('parseMetafieldValue', () => {
  it('returns string for scalar types', () => {
    expect(parseMetafieldValue('single_line_text_field', 'hello')).toBe('hello')
    expect(parseMetafieldValue('file_reference', 'gid://x')).toBe('gid://x')
  })
  it('returns array for list types', () => {
    expect(parseMetafieldValue('list.file_reference', '["gid://a","gid://b"]')).toEqual(['gid://a', 'gid://b'])
  })
  it('returns empty array for null list value', () => {
    expect(parseMetafieldValue('list.product_reference', null)).toEqual([])
  })
  it('returns empty string for null scalar value', () => {
    expect(parseMetafieldValue('single_line_text_field', null)).toBe('')
  })
})
