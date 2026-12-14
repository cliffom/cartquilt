from PIL import Image,ImageChops
import hashlib
def comp(a,b,rect):
 left,right=[Image.open(name+".png").convert("RGB").crop(rect) for name in [a,b]]
 print(a,b,rect,hashlib.sha256(left.tobytes()).hexdigest(),hashlib.sha256(right.tobytes()).hexdigest(),ImageChops.difference(left,right).getbbox())
comp("chromium-contrast-art","chromium-contrast-blockout",(0,85,228,133))
for browser in ["chromium","webkit"]:
 comp(browser+"-first",browser+"-second",(305,649,716,681))
comp("chromium-contrast-sprites","chromium-contrast-blockout",(0,85,228,133))
