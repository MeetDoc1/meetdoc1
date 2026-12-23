import app from './index.mjs'

const port = Number(process.env.PORT || 8001)
app.listen(port, () => {
  console.log(`[MeetDoc Payments] bKash API listening on http://127.0.0.1:${port}`)
})
