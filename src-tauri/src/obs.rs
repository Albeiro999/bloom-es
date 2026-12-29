//! Whether OBS Studio is recording or live, asked to the WebSocket server that OBS
//! has inside (obs-websocket 5, in OBS 28 and later). Only this PC's OBS, and only
//! questions: Bloom never tells it to do anything.

use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::io::{Error, ErrorKind, Read, Result, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::time::Duration;
use windows::Win32::Security::Cryptography::{BCryptHash, BCRYPT_SHA256_ALG_HANDLE};

const DEFAULT_PORT: u16 = 4455;
const PATIENCE: Duration = Duration::from_millis(1500);
const MAX_MESSAGE: usize = 1024 * 1024;

const TEXT: u8 = 1;
const CLOSE: u8 = 8;
const PING: u8 = 9;
const PONG: u8 = 10;

/// What OBS has going, each with the time it shows (`00:12:33`).
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Status {
    pub(crate) live: Option<String>,
    pub(crate) recording: Option<String>,
    pub(crate) paused: bool,
}

pub(crate) struct Obs {
    stream: TcpStream,
}

/// How OBS's server is set up, from the file where OBS itself keeps it. Its
/// password never leaves this function's caller: it only answers OBS's challenge.
struct Door {
    port: u16,
    password: String,
}

fn door(config: &str) -> Option<Door> {
    let config: Value = serde_json::from_str(config).ok()?;
    if config["server_enabled"] == false {
        return None;
    }
    let port = config["server_port"].as_u64();
    let password = config["server_password"].as_str().unwrap_or_default();
    Some(Door {
        port: port
            .and_then(|port| u16::try_from(port).ok())
            .unwrap_or(DEFAULT_PORT),
        password: password.into(),
    })
}

fn sha256(text: &str) -> Result<String> {
    let mut digest = [0u8; 32];
    let bytes = text.as_bytes();
    unsafe { BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, bytes, &mut digest) }
        .ok()
        .map_err(Error::other)?;
    Ok(STANDARD.encode(digest))
}

/// The answer to OBS's challenge, which proves the password without sending it.
fn proof(password: &str, salt: &str, challenge: &str) -> Result<String> {
    let secret = sha256(&format!("{password}{salt}"))?;
    sha256(&format!("{secret}{challenge}"))
}

fn broken(why: &str) -> Error {
    Error::new(ErrorKind::InvalidData, why)
}

/// A frame from here to OBS. The mask is there to protect the proxies on the way,
/// and there are none: it is zero, which leaves the text as it is.
fn frame(kind: u8, payload: &[u8]) -> Vec<u8> {
    let mut frame = vec![0x80 | kind];
    match payload.len() {
        short @ 0..=125 => frame.push(0x80 | short as u8),
        long => {
            // Bloom's questions are far below 64 KB.
            frame.push(0x80 | 126);
            frame.extend((long as u16).to_be_bytes());
        }
    }
    frame.extend([0; 4]);
    frame.extend(payload);
    frame
}

/// The next piece of a message: whether it is the last one, its kind and its bytes.
fn read_frame(stream: &mut impl Read) -> Result<(bool, u8, Vec<u8>)> {
    let mut head = [0u8; 2];
    stream.read_exact(&mut head)?;
    let length = match head[1] {
        126 => {
            let mut length = [0u8; 2];
            stream.read_exact(&mut length)?;
            u64::from(u16::from_be_bytes(length))
        }
        127 => {
            let mut length = [0u8; 8];
            stream.read_exact(&mut length)?;
            u64::from_be_bytes(length)
        }
        // A server never masks.
        128.. => return Err(broken("masked")),
        short => u64::from(short),
    };
    if length > MAX_MESSAGE as u64 {
        return Err(broken("too long"));
    }
    let mut payload = vec![0; length as usize];
    stream.read_exact(&mut payload)?;
    Ok((head[0] & 0x80 != 0, head[0] & 0x0F, payload))
}

/// A whole message, answering what the protocol asks for in between.
fn read_message(stream: &mut (impl Read + Write)) -> Result<Value> {
    let mut message = Vec::new();
    loop {
        let (last, kind, payload) = read_frame(stream)?;
        match kind {
            0 | TEXT => message.extend(payload),
            PING => {
                stream.write_all(&frame(PONG, &payload[..payload.len().min(125)]))?;
                continue;
            }
            PONG => continue,
            CLOSE => return Err(ErrorKind::ConnectionAborted.into()),
            _ => return Err(broken("not text")),
        }
        if message.len() > MAX_MESSAGE {
            return Err(broken("too long"));
        }
        if last {
            return Ok(serde_json::from_slice(&message)?);
        }
    }
}

/// `00:12:33.450` without the thousandths.
fn clock(answer: &Value) -> String {
    let time = answer["outputTimecode"].as_str().unwrap_or_default();
    let time = time.split('.').next().unwrap_or_default();
    time.chars().take(12).collect()
}

fn status(stream: &Value, record: &Value) -> Status {
    let on = |answer: &Value| answer["outputActive"] == true;
    Status {
        live: on(stream).then(|| clock(stream)),
        recording: on(record).then(|| clock(record)),
        paused: on(record) && record["outputPaused"] == true,
    }
}

impl Obs {
    /// Fails at once if OBS is closed or its server is off.
    pub(crate) fn connect() -> Result<Self> {
        let config = std::env::var_os("APPDATA").and_then(|roaming| {
            let own = r"obs-studio\plugin_config\obs-websocket\config.json";
            std::fs::read_to_string(std::path::Path::new(&roaming).join(own)).ok()
        });
        let door = match config {
            Some(config) => door(&config).ok_or(ErrorKind::ConnectionRefused)?,
            None => Door {
                port: DEFAULT_PORT,
                password: String::new(),
            },
        };
        Self::open(&door)
    }

    fn open(door: &Door) -> Result<Self> {
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, door.port));
        // With OBS closed Windows keeps trying until the limit.
        let mut stream = TcpStream::connect_timeout(&address, Duration::from_millis(250))?;
        stream.set_read_timeout(Some(PATIENCE))?;
        stream.set_write_timeout(Some(PATIENCE))?;
        write!(
            stream,
            "GET / HTTP/1.1\r\nHost: {address}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
             Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: Qmxvb20gYXNrcyBPQlMhIQ==\r\n\r\n"
        )?;
        let mut reply = Vec::new();
        while !reply.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte)?;
            reply.push(byte[0]);
            if reply.len() > 4096 {
                return Err(broken("not a WebSocket"));
            }
        }
        if !reply.starts_with(b"HTTP/1.1 101 ") {
            return Err(broken("not a WebSocket"));
        }
        let mut obs = Self { stream };
        let hello = read_message(&mut obs.stream)?;
        // No events: Bloom asks when it wants to know.
        let mut identify = json!({ "rpcVersion": 1, "eventSubscriptions": 0 });
        let asked = &hello["d"]["authentication"];
        if let (Some(salt), Some(challenge)) = (asked["salt"].as_str(), asked["challenge"].as_str())
        {
            identify["authentication"] = proof(&door.password, salt, challenge)?.into();
        }
        obs.send(1, &identify)?;
        // With a wrong password it hangs up here.
        match read_message(&mut obs.stream)?["op"].as_u64() {
            Some(2) => Ok(obs),
            _ => Err(broken("not identified")),
        }
    }

    fn send(&mut self, op: u8, data: &Value) -> Result<()> {
        let message = json!({ "op": op, "d": data }).to_string();
        self.stream.write_all(&frame(TEXT, message.as_bytes()))
    }

    fn ask(&mut self, what: &str) -> Result<Value> {
        self.send(6, &json!({ "requestType": what, "requestId": what }))?;
        for _ in 0..8 {
            let mut message = read_message(&mut self.stream)?;
            if message["op"] == 7 && message["d"]["requestId"] == what {
                return Ok(message["d"]["responseData"].take());
            }
        }
        Err(broken("no answer"))
    }

    pub(crate) fn status(&mut self) -> Result<Status> {
        let stream = self.ask("GetStreamStatus")?;
        let record = self.ask("GetRecordStatus")?;
        Ok(status(&stream, &record))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn the_password_is_proved_and_not_sent() {
        // Worked out apart, with another implementation of SHA-256.
        assert_eq!(
            proof("bloom", "c2FsdA==", "Y2hhbGxlbmdl").unwrap(),
            "JNDnUkmmXyx9h6DvgE+zDvzzRp2fH+jyndUJUlnH8p4="
        );
    }

    #[test]
    fn its_settings_say_where_it_listens() {
        let on = door(r#"{"server_enabled":true,"server_port":4460,"server_password":"x"}"#);
        assert!(on.is_some_and(|door| door.port == 4460 && door.password == "x"));
        assert!(door(r#"{"server_enabled":false,"server_port":4455}"#).is_none());
        assert!(door("{}").is_some_and(|door| door.port == DEFAULT_PORT));
        assert!(door(r#"{"server_port":99999}"#).is_some_and(|door| door.port == DEFAULT_PORT));
        assert!(door("nonsense").is_none());
    }

    #[test]
    fn reads_messages_in_pieces_and_refuses_broken_ones() {
        let read = |bytes: &[u8]| read_message(&mut std::io::Cursor::new(bytes.to_vec()));
        let whole = [&[0x81, 7][..], br#"{"a":1}"#].concat();
        assert_eq!(read(&whole).unwrap(), json!({"a": 1}));
        let pieces = [&[0x01, 3][..], br#"{"a"#, &[0x80, 126, 0, 4], br#"":1}"#].concat();
        assert_eq!(read(&pieces).unwrap(), json!({"a": 1}));
        assert!(read(&[0x88, 0]).is_err());
        assert!(read(&[0x81, 127, 255, 255, 255, 255, 255, 255, 255, 255]).is_err());
        for end in 0..whole.len() {
            assert!(read(&whole[..end]).is_err());
        }
    }

    /// Plays OBS's part: checks the proof and answers the two questions.
    fn pretend_obs(listener: TcpListener) -> Result<()> {
        let (mut stream, _) = listener.accept()?;
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte)?;
            request.push(byte[0]);
        }
        stream.write_all(b"HTTP/1.1 101 Switching Protocols\r\n\r\n")?;
        let say = |stream: &mut TcpStream, message: Value| {
            let text = message.to_string();
            stream.write_all(&[0x81, 126])?;
            stream.write_all(&(text.len() as u16).to_be_bytes())?;
            stream.write_all(text.as_bytes())
        };
        let hear = |stream: &mut TcpStream| -> Result<Value> {
            let mut head = [0u8; 2];
            stream.read_exact(&mut head)?;
            assert_ne!(head[1] & 0x80, 0, "a client always masks");
            let mut length = usize::from(head[1] & 0x7F);
            if length == 126 {
                let mut long = [0u8; 2];
                stream.read_exact(&mut long)?;
                length = usize::from(u16::from_be_bytes(long));
            }
            let mut text = vec![0; length + 4];
            stream.read_exact(&mut text)?;
            Ok(serde_json::from_slice(&text[4..])?)
        };
        say(
            &mut stream,
            json!({"op":0,"d":{"authentication":{"salt":"s","challenge":"c"}}}),
        )?;
        let identify = hear(&mut stream)?;
        if identify["d"]["authentication"] != proof("right", "s", "c")? {
            return Ok(());
        }
        say(&mut stream, json!({"op":2,"d":{}}))?;
        // A ping in between, and an answer to something else.
        stream.write_all(&[0x89, 0])?;
        say(&mut stream, json!({"op":7,"d":{"requestId":"other"}}))?;
        for data in [
            json!({"outputActive":false,"outputTimecode":"00:00:00.000"}),
            json!({"outputActive":true,"outputPaused":true,"outputTimecode":"00:12:33.450"}),
        ] {
            let mut asked = hear(&mut stream);
            // The pong comes first: it has no text to read.
            if asked.is_err() {
                asked = hear(&mut stream);
            }
            let id = asked?["d"]["requestId"].clone();
            say(
                &mut stream,
                json!({"op":7,"d":{"requestId":id,"responseData":data}}),
            )?;
        }
        Ok(())
    }

    #[test]
    fn asks_an_obs_with_a_password() {
        let talk = |password: &str| {
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            let port = listener.local_addr().unwrap().port();
            let obs = std::thread::spawn(move || pretend_obs(listener));
            let answer = Obs::open(&Door {
                port,
                password: password.into(),
            })
            .and_then(|mut obs| obs.status());
            obs.join().unwrap().unwrap();
            answer
        };
        assert_eq!(
            talk("right").unwrap(),
            Status {
                live: None,
                recording: Some("00:12:33".into()),
                paused: true,
            }
        );
        assert!(talk("wrong").is_err());
    }
}
