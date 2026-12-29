# press.py KEY [KEY]: holds the first ones down and presses the last, for real (XTest)
import ctypes,sys,time
X=ctypes.CDLL('libX11.so.6'); T=ctypes.CDLL('libXtst.so.6'); X.XOpenDisplay.restype=ctypes.c_void_p; X.XStringToKeysym.restype=ctypes.c_ulong; d=ctypes.c_void_p(X.XOpenDisplay(None))
k=[X.XKeysymToKeycode(d,ctypes.c_ulong(X.XStringToKeysym(a.encode()))) for a in sys.argv[1:]]
for a,on in [(a,1) for a in k]+[(a,0) for a in k[::-1]]: T.XTestFakeKeyEvent(d,a,on,0); X.XFlush(d); time.sleep(.05)
X.XCloseDisplay(d)
