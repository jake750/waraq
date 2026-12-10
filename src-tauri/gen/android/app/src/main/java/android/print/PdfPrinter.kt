package android.print

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Drives a PrintDocumentAdapter straight into a PDF file, without the system print dialog.
 * Lives in android.print because LayoutResultCallback/WriteResultCallback have package-private constructors.
 * `done` is called exactly once, whichever callback ends the job (or throws); a failed job leaves no file.
 */
class PdfPrinter(private val attributes: PrintAttributes) {
  fun print(adapter: PrintDocumentAdapter, out: File, cancel: CancellationSignal, done: (Boolean, String?) -> Unit) {
    val settled = AtomicBoolean(false)
    var pfd: ParcelFileDescriptor? = null
    fun finish(ok: Boolean, err: String?) {
      if (!settled.compareAndSet(false, true)) return
      try {
        pfd?.close()
      } catch (_: Exception) {
      }
      try {
        adapter.onFinish()
      } catch (_: Exception) {
      }
      if (!ok) out.delete()
      done(ok, err)
    }
    try {
      adapter.onStart()
      adapter.onLayout(null, attributes, cancel, object : PrintDocumentAdapter.LayoutResultCallback() {
        override fun onLayoutFinished(info: PrintDocumentInfo, changed: Boolean) {
          try {
            val file = ParcelFileDescriptor.open(
              out,
              ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE or ParcelFileDescriptor.MODE_READ_WRITE,
            )
            pfd = file
            adapter.onWrite(arrayOf(PageRange.ALL_PAGES), file, cancel, object : PrintDocumentAdapter.WriteResultCallback() {
              override fun onWriteFinished(pages: Array<PageRange>) = finish(true, null)
              override fun onWriteFailed(error: CharSequence?) = finish(false, error?.toString() ?: "engine-failed")
              override fun onWriteCancelled() = finish(false, "cancelled")
            })
          } catch (e: Exception) {
            finish(false, "engine-failed")
          }
        }

        override fun onLayoutFailed(error: CharSequence?) = finish(false, error?.toString() ?: "engine-failed")
        override fun onLayoutCancelled() = finish(false, "cancelled")
      }, null)
    } catch (e: Exception) {
      finish(false, "engine-failed")
    }
  }
}
