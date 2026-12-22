package com.nulljosh.talli

import io.ktor.client.plugins.cookies.CookiesStorage
import io.ktor.http.Cookie
import io.ktor.http.CookieEncoding
import io.ktor.http.Url
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Where a platform keeps the sign-in between launches. */
interface SessionStore {
    fun load(): String?
    fun save(value: String?)
}

/** Keeps the server's cookies between launches, so nobody signs in every time. Only ever sent to [host]. */
class SavedCookies(private val host: String, private val store: SessionStore) : CookiesStorage {
    private val lock = Mutex()
    private val jar: MutableMap<String, String> by lazy {
        store.load().orEmpty().lines().filter { '\t' in it }
            .associateTo(mutableMapOf()) { it.substringBefore('\t') to it.substringAfter('\t') }
    }

    override suspend fun get(requestUrl: Url): List<Cookie> = lock.withLock {
        if (requestUrl.host != host) return emptyList()
        // Sent back exactly as they came. Encoding them again made the server reject the sign-in.
        jar.map { (name, value) -> Cookie(name, value, CookieEncoding.RAW) }
    }

    override suspend fun addCookie(requestUrl: Url, cookie: Cookie): Unit = lock.withLock {
        if (requestUrl.host != host) return
        if (cookie.maxAge == 0 || cookie.value.isEmpty()) jar.remove(cookie.name) else jar[cookie.name] = cookie.value
        write()
    }

    suspend fun clear(): Unit = lock.withLock {
        jar.clear()
        write()
    }

    private fun write() = store.save(jar.entries.joinToString("\n") { "${it.key}\t${it.value}" }.ifEmpty { null })

    override fun close() = Unit
}
