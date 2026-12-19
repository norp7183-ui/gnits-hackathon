"""Isolated, view-only Windows client capture for the approved scrcpy window."""
import ctypes
from ctypes import wintypes
from io import BytesIO
from pathlib import PureWindowsPath
import struct
import sys
from time import monotonic, sleep

from src.image_analysis import ImageLimits
from src.video.e88 import MAX_ERROR_BYTES, MAX_JPEG_BYTES, MirrorCaptureError

TITLE = "GUARDIAN-USB-Mirror"
UNCHANGED_SECONDS = 10
PW_CLIENTONLY = 0x1
PW_RENDERFULLCONTENT = 0x2


class BitmapInfoHeader(ctypes.Structure):
    _fields_ = [
        ("size", wintypes.DWORD), ("width", wintypes.LONG), ("height", wintypes.LONG),
        ("planes", wintypes.WORD), ("bits", wintypes.WORD), ("compression", wintypes.DWORD),
        ("image_size", wintypes.DWORD), ("x", wintypes.LONG), ("y", wintypes.LONG),
        ("used", wintypes.DWORD), ("important", wintypes.DWORD),
    ]


def print_client(*, window, width, height):
    """Render the exact verified HWND to a private bitmap, without reading the desktop."""
    from PIL import Image

    gdi = ctypes.WinDLL("gdi32", use_last_error=True)
    user = window.user
    gdi.CreateCompatibleDC.argtypes = [wintypes.HDC]
    gdi.CreateCompatibleDC.restype = wintypes.HDC
    gdi.CreateDIBSection.argtypes = [wintypes.HDC, ctypes.POINTER(BitmapInfoHeader),
                                    wintypes.UINT, ctypes.POINTER(ctypes.c_void_p),
                                    wintypes.HANDLE, wintypes.DWORD]
    gdi.CreateDIBSection.restype = wintypes.HBITMAP
    gdi.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    gdi.SelectObject.restype = wintypes.HGDIOBJ
    gdi.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    gdi.DeleteDC.argtypes = [wintypes.HDC]
    user.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
    user.PrintWindow.restype = wintypes.BOOL

    dc = gdi.CreateCompatibleDC(None)
    if not dc:
        raise MirrorCaptureError("Could not allocate E88 window capture context")
    bitmap = previous = None
    try:
        bits = ctypes.c_void_p()
        info = BitmapInfoHeader(ctypes.sizeof(BitmapInfoHeader), width, -height,
                                1, 32, 0, 0, 0, 0, 0, 0)
        bitmap = gdi.CreateDIBSection(dc, ctypes.byref(info), 0, ctypes.byref(bits), None, 0)
        if not bitmap or not bits.value:
            raise MirrorCaptureError("Could not allocate E88 window capture bitmap")
        previous = gdi.SelectObject(dc, bitmap)
        if not previous or previous == ctypes.c_void_p(-1).value:
            previous = None
            raise MirrorCaptureError("Could not select E88 window capture bitmap")
        size = width * height * 4
        ctypes.memset(bits, 0, size)
        # The full-content flag is necessary for scrcpy's accelerated renderer.
        # A client-only capture without it can contain overlapping windows.
        if not user.PrintWindow(window.hwnd, dc, PW_CLIENTONLY | PW_RENDERFULLCONTENT):
            raise MirrorCaptureError("Windows could not render the E88 mirror client")
        return Image.frombytes("RGB", (width, height), ctypes.string_at(bits, size), "raw", "BGRX")
    finally:
        if previous:
            gdi.SelectObject(dc, previous)
        if bitmap:
            gdi.DeleteObject(bitmap)
        gdi.DeleteDC(dc)


class MirrorWindow:
    def __init__(self):
        if sys.platform != "win32":
            raise MirrorCaptureError("E88 USB mirror capture requires Windows")
        self.user = ctypes.WinDLL("user32", use_last_error=True)
        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self._configure()
        # Match screen pixel coordinates on a high-DPI Windows desktop.
        try:
            self.user.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        except AttributeError:
            pass
        self.hwnd = self.user.FindWindowW(None, TITLE)
        if not self.hwnd:
            raise MirrorCaptureError("GUARDIAN-USB-Mirror window not found")
        self.pid = self._pid()
        self._verify_process()
        self.limits = ImageLimits.from_environment()

    def _configure(self):
        user, kernel = self.user, self.kernel
        user.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        user.FindWindowW.restype = wintypes.HWND
        for name in ("IsWindow", "IsIconic", "IsWindowVisible"):
            getattr(user, name).argtypes = [wintypes.HWND]
        user.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        user.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
        kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR,
                                                     ctypes.POINTER(wintypes.DWORD)]
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]

    def _pid(self):
        pid = wintypes.DWORD()
        self.user.GetWindowThreadProcessId(self.hwnd, ctypes.byref(pid))
        return pid.value

    def _verify_process(self):
        handle = self.kernel.OpenProcess(0x1000, False, self.pid)  # query limited information
        if not handle:
            raise MirrorCaptureError("Could not verify the scrcpy window process")
        try:
            path = ctypes.create_unicode_buffer(32768)
            length = wintypes.DWORD(len(path))
            if (not self.kernel.QueryFullProcessImageNameW(handle, 0, path, ctypes.byref(length)) or
                    PureWindowsPath(path.value).name.lower() != "scrcpy.exe"):
                raise MirrorCaptureError("GUARDIAN-USB-Mirror is not a scrcpy window")
        finally:
            self.kernel.CloseHandle(handle)

    def bounds(self):
        user, hwnd = self.user, self.hwnd
        title = ctypes.create_unicode_buffer(256)
        if (not user.IsWindow(hwnd) or self._pid() != self.pid or
                not user.GetWindowTextW(hwnd, title, len(title)) or title.value != TITLE):
            raise MirrorCaptureError("GUARDIAN-USB-Mirror disconnected or closed")
        if not user.IsWindowVisible(hwnd) or user.IsIconic(hwnd):
            raise MirrorCaptureError("Keep GUARDIAN-USB-Mirror restored and visible; do not minimize it")
        rect, origin = wintypes.RECT(), wintypes.POINT(0, 0)
        if not user.GetClientRect(hwnd, ctypes.byref(rect)) or not user.ClientToScreen(hwnd, ctypes.byref(origin)):
            raise MirrorCaptureError("Could not locate the mirror client region")
        width, height = rect.right, rect.bottom
        if not width > height > 0:
            raise MirrorCaptureError("Display the RC UFO live camera in landscape orientation")
        if max(width, height) > self.limits.dimension or width * height > self.limits.pixels:
            raise MirrorCaptureError("Mirror client dimensions exceed the configured image limits")
        left, top = origin.x, origin.y
        right, bottom = left + width, top + height
        return left, top, right, bottom


def capture_image(window, expected, grab):
    if window.bounds() != expected:
        raise MirrorCaptureError("Mirror window moved or changed orientation; restart analysis")
    image = grab(window=window, width=expected[2] - expected[0], height=expected[3] - expected[1]).convert("RGB")
    if window.bounds() != expected or image.size != (expected[2] - expected[0], expected[3] - expected[1]):
        raise MirrorCaptureError("Mirror visibility or dimensions changed during capture")
    return image


def camera_sample(image):
    width, height = image.size
    # Ignore the RC UFO controls and Android navigation strip when checking
    # for a dark or frozen camera image. Detector input remains the full client.
    sample = image.crop((int(width * .05), int(height * .22), int(width * .9), int(height * .95)))
    sample = sample.resize((64, 32))
    if all(high <= 8 for _, high in sample.getextrema()):
        raise MirrorCaptureError("Mirror camera region is black or too dark to verify")
    return sample.tobytes()


def capture(output, fps, window=None, grab=None):
    ready = False
    try:
        if grab is None:
            grab = print_client
        window = window if window is not None else MirrorWindow()
        bounds = window.bounds()
        previous = None
        changed_at = next_due = monotonic()
        while True:
            sleep(max(0, next_due - monotonic()))
            image = capture_image(window, bounds, grab)
            sample = camera_sample(image)
            now = monotonic()
            if sample != previous:
                changed_at = now
            elif now - changed_at >= UNCHANGED_SECONDS:
                raise MirrorCaptureError("Mirror camera region stopped changing; verify RC UFO and reconnect")
            previous = sample
            with BytesIO() as buffer:
                image.save(buffer, "JPEG", quality=78)
                jpeg = buffer.getvalue()
            if not jpeg or len(jpeg) > MAX_JPEG_BYTES:
                raise MirrorCaptureError("Mirror frame exceeds the capture packet limit")
            if not ready:
                output.write(b"1")
                ready = True
            output.write(struct.pack("!I", len(jpeg)))
            output.write(jpeg)
            output.flush()
            next_due = max(next_due + 1 / fps, monotonic())
    except BrokenPipeError:
        return
    except Exception as exc:
        message = str(exc) if isinstance(exc, MirrorCaptureError) else "Windows mirror screen capture failed"
        encoded = message.encode("utf-8")[:MAX_ERROR_BYTES]
        try:
            output.write(struct.pack("!I", 0) if ready else b"0")
            output.write(struct.pack("!I", len(encoded)))
            output.write(encoded)
            output.flush()
        except BrokenPipeError:
            pass


if __name__ == "__main__":
    capture(sys.stdout.buffer, float(sys.argv[1]))
