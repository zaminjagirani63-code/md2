# ZAMIN V2 MD BOT (Multi-user)

Website par koi bhi apna number daal kar pairing code le sakta hai, WhatsApp me link karta hai, aur uska apna bot chalu ho jata hai.

## Local test
```
npm install
cp .env.example .env
npm start
```
Browser me http://localhost:3000 kholo.

## GitHub
Repo banao aur saari files upload karo (`.env`, `sessions`, `data.json` upload na karo).

## Railway deploy
1. railway.app > New Project > Deploy from GitHub repo
2. Settings > Networking > Generate Domain (ye aapki website ka link hoga)
3. Settings > Volumes: naya volume, mount path `/data`
4. Variables:
   - `OWNER_NUMBER` = apna number (923001234567)
   - `SESSION_DIR` = /data/sessions
   - `DATA_FILE` = /data/data.json
   - `MAX_USERS` = 30 (apne Railway plan ki RAM ke hisab se)
5. Deploy ke baad domain khol kar pairing page dekho.

## Dhyan rakhne wali baatein
- Har linked user ka session aapke server par save hota hai. Users ko bata do ke wo kabhi bhi WhatsApp > Linked devices se logout kar sakte hain.
- Har session RAM leta hai (takreeban 50-100MB). MAX_USERS usi hisab se rakho.
- Unofficial bots se WhatsApp number ban hone ka khatra rehta hai. Users ko ye bata do.
- Owner-only mode ke liye user `.botmute on` use kare, warna doosre log bhi us number ko commands de sakte hain.
