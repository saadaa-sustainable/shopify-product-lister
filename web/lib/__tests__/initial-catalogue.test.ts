import { gunzipSync } from 'node:zlib'
import { catalogue } from '../initial-catalogue'
jest.mock('../subpage-snapshots', () => ({ STOREFRONT_TOKEN: 'test' }))
const original = global.fetch
afterEach(() => {global.fetch = original})
const query = '{ collection(handle: "men") { products(first: 40, sortKey: BEST_SELLING) { nodes { id } pageInfo { hasNextPage endCursor } } } }'
test('serves the exact original and subsequent requests in order', async () => {
  const page = (hasNextPage:boolean) => ({ok:true,json:async()=>({data:{collection:{products:{nodes:[{id:1}],pageInfo:{hasNextPage,endCursor:'abc'}}}}})})
  global.fetch = jest.fn().mockResolvedValueOnce(page(true)).mockResolvedValueOnce(page(false))
  const result = JSON.parse(gunzipSync(Buffer.from(await catalogue('2025-10',query),'base64')).toString())
  expect(result.map((r:string[])=>r[1])).toEqual([query,query.replace('40','100, after: "abc"')])
  expect(JSON.parse(result[0][2]).data.collection.products.nodes).toEqual([{id:1}])
})
test('never caches an error response, private or malformed request', async () => {
  global.fetch = jest.fn().mockResolvedValue({ok:true,json:async()=>({errors:[{}]})})
  await expect(catalogue('2025-10',query)).rejects.toThrow('Empty or invalid')
  await expect(catalogue('2025-10','mutation { customer }')).rejects.toThrow('Unexpected')
  await expect(catalogue('2025-10',query+' customer')).rejects.toThrow('Unexpected')
  expect(global.fetch).toHaveBeenCalledTimes(1)
})
