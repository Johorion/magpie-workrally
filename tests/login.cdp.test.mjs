import test from "node:test"
import assert from "node:assert/strict"

import { _internal } from "../src/login.mjs"

const { browserCookies } = _internal

function versionFetch({ ok = true, body = { webSocketDebuggerUrl: "ws://debug/browser" } } = {}) {
  const calls = []
  const doFetch = async (url) => {
    calls.push(url)
    return { ok, json: async () => body }
  }
  return { doFetch, calls }
}

function connectionWith(handlers) {
  const methods = []
  let closed = false
  const connection = {
    send(method) {
      methods.push(method)
      const handler = handlers[method]
      if (!handler) return Promise.reject(new Error(`'${method}' wasn't found`))
      try {
        return Promise.resolve(handler())
      } catch (error) {
        return Promise.reject(error)
      }
    },
    close() {
      closed = true
    },
  }
  return { connection, methods, isClosed: () => closed }
}

const COOKIE = { name: "koa:sess", value: "a", domain: "workrally.qq.com" }

test("browserCookies: Storage.getCookies 可用时优先用它", async () => {
  const { doFetch } = versionFetch()
  const { connection, methods } = connectionWith({ "Storage.getCookies": () => ({ cookies: [COOKIE] }) })
  const cookies = await browserCookies(9999, { doFetch, connect: async () => connection })
  assert.deepEqual(cookies, [COOKIE])
  assert.deepEqual(methods, ["Storage.getCookies"], "不应再调用旧命令")
})

test("browserCookies: Storage 报错时回退 Network.getAllCookies（旧版 Chromium）", async () => {
  const { doFetch } = versionFetch()
  const { connection, methods } = connectionWith({ "Network.getAllCookies": () => ({ cookies: [COOKIE] }) })
  const cookies = await browserCookies(9999, { doFetch, connect: async () => connection })
  assert.deepEqual(cookies, [COOKIE])
  assert.deepEqual(methods, ["Storage.getCookies", "Network.getAllCookies"])
})

test("browserCookies: Storage 返回空数组时也用旧命令兜底", async () => {
  const { doFetch } = versionFetch()
  const { connection } = connectionWith({
    "Storage.getCookies": () => ({ cookies: [] }),
    "Network.getAllCookies": () => ({ cookies: [COOKIE] }),
  })
  const cookies = await browserCookies(9999, { doFetch, connect: async () => connection })
  assert.deepEqual(cookies, [COOKIE])
})

test("browserCookies: 两个命令都不可用时返回空数组且连接被关闭", async () => {
  const { doFetch } = versionFetch()
  const { connection, isClosed } = connectionWith({})
  const cookies = await browserCookies(9999, { doFetch, connect: async () => connection })
  assert.deepEqual(cookies, [])
  assert.equal(isClosed(), true)
})

test("browserCookies: 调试端口非 200 时返回空数组且不建立连接", async () => {
  const { doFetch } = versionFetch({ ok: false })
  let connected = false
  const cookies = await browserCookies(9999, {
    doFetch,
    connect: async () => {
      connected = true
      return { send: async () => ({}), close() {} }
    },
  })
  assert.deepEqual(cookies, [])
  assert.equal(connected, false)
})

test("browserCookies: /json/version 没有 webSocketDebuggerUrl 时返回空数组", async () => {
  const { doFetch } = versionFetch({ body: {} })
  let connected = false
  const cookies = await browserCookies(9999, {
    doFetch,
    connect: async () => {
      connected = true
      return { send: async () => ({}), close() {} }
    },
  })
  assert.deepEqual(cookies, [])
  assert.equal(connected, false)
})
