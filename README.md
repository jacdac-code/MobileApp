# Message My Wife - Web SMS App

A lightweight web app that lets you send text messages to your wife.

## Features

- Clean web UI optimized for desktop and mobile
- Sends SMS via Twilio (`SMS_MODE=twilio`)
- Safe testing mode without external API calls (`SMS_MODE=mock`)
- Health endpoint and recent message activity

## Quick Start

1. Copy env file:

```sh
cp .env.example .env
```

2. Edit `.env` with your values.

3. Run app:

```sh
npm start
```

4. Open:

`http://localhost:3000`

## Environment Variables

- `PORT`: HTTP port (default `3000`)
- `SMS_MODE`: `mock` or `twilio`
- `WIFE_PHONE`: destination phone number in E.164 format
- `TWILIO_ACCOUNT_SID`: required for Twilio mode
- `TWILIO_AUTH_TOKEN`: required for Twilio mode
- `TWILIO_FROM_PHONE`: required for Twilio mode

## API

### `GET /api/health`
Returns mode, recipient status, and recent activity.

### `POST /api/send-sms`
Body:

```json
{
  "message": "Hey love, dinner is ready."
}
```

## Notes

- In mock mode, messages are logged to server output and treated as successful sends.
- For production use, place this behind authentication and HTTPS.
