"""Capture process whose stdout carries a ready byte and length-prefixed JPEGs."""
import struct
import sys


def capture(output):
    import cv2

    backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
    camera = cv2.VideoCapture(0, backend)
    try:
        if not camera.isOpened():
            return
        camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        output.write(b"1")
        output.flush()
        while True:
            ok, image = camera.read()
            if not ok or image is None:
                return
            height, width = image.shape[:2]
            scale = min(1, 640 / width, 480 / height)
            if scale < 1:
                image = cv2.resize(image, (max(1, int(width * scale)), max(1, int(height * scale))))
            ok, jpeg = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 78])
            if not ok:
                return
            output.write(struct.pack("!I", jpeg.nbytes))
            output.write(jpeg.tobytes())
            output.flush()
    finally:
        camera.release()


if __name__ == "__main__":
    sys.path.append(sys.argv[1])
    capture(sys.stdout.buffer)
