//! The little HTTP/1.1 that Bloom's two doors inside this PC need (the agents'
//! hooks and the open API): one request per connection, always with a key, and
//! never from a web page. No chunking, persistence or CORS.

use std::io::{Read, Write};
use std::net::{Shutdown, TcpStream};
use std::time::{Duration, Instant};
use windows::Win32::Security::Cryptography::{
    BCryptGenRandom, BCRYPT_ALG_HANDLE, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
};

const MAX_HEADERS: usize = 4096;
/// For a whole request, however slowly it comes.
const PATIENCE: Duration = Duration::from_secs(2);

pub(crate) const BAD_REQUEST: &str = "400 Bad Request";
pub(crate) const NOT_FOUND: &str = "404 Not Found";

#[derive(Debug, PartialEq)]
pub(crate) struct Head {
    pub(crate) method: String,
    pub(crate) path: String,
    length: usize,
    /// It waits for a go-ahead before sending the body.
    expects: bool,
}

/// Compares in the same time whatever the difference, so it can't be guessed
/// letter by letter.
fn same_key(a: &str, b: &str) -> bool {
    let differences = a
        .bytes()
        .zip(b.bytes())
        .fold(0, |all, (a, b)| all | (a ^ b));
    a.len() == b.len() && differences == 0
}

/// 64 hexadecimal digits from Windows' own generator.
pub(crate) fn new_key() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    let algorithm = BCRYPT_ALG_HANDLE::default();
    unsafe { BCryptGenRandom(Some(algorithm), &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) }
        .ok()
        .map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Reads everything but the body, and refuses what doesn't come from a program
/// that has the key.
pub(crate) fn read_head(
    stream: &mut impl Read,
    key: &str,
    max_body: usize,
) -> Result<Head, &'static str> {
    let mut headers = Vec::new();
    while !headers.ends_with(b"\r\n\r\n") {
        if headers.len() >= MAX_HEADERS {
            return Err("431 Request Header Fields Too Large");
        }
        let mut byte = [0];
        stream.read_exact(&mut byte).map_err(|_| BAD_REQUEST)?;
        headers.push(byte[0]);
    }
    let headers = std::str::from_utf8(&headers).map_err(|_| BAD_REQUEST)?;
    let mut lines = headers.split("\r\n");
    let first: Vec<&str> = lines.next().unwrap_or_default().split(' ').collect();
    let [method, path, "HTTP/1.1"] = first[..] else {
        return Err(BAD_REQUEST);
    };
    let mut length = None;
    let mut authenticated = false;
    let mut json = false;
    let mut expects = false;
    for line in lines.filter(|line| !line.is_empty()) {
        let (name, value) = line.split_once(':').ok_or(BAD_REQUEST)?;
        let value = value.trim();
        match name.to_ascii_lowercase().as_str() {
            "content-length" => {
                if length.is_some() {
                    return Err(BAD_REQUEST);
                }
                length = Some(value.parse::<usize>().map_err(|_| BAD_REQUEST)?);
            }
            "authorization" => {
                authenticated = value
                    .strip_prefix("Bearer ")
                    .is_some_and(|sent| same_key(sent, key));
            }
            "content-type" => json = value.split(';').next() == Some("application/json"),
            "expect" => expects = value.eq_ignore_ascii_case("100-continue"),
            // A page that got its own name to point at this PC.
            "host" => {
                let host = value.rsplit_once(':').map_or(value, |(host, _)| host);
                if host != "127.0.0.1" && !host.eq_ignore_ascii_case("localhost") {
                    return Err("403 Forbidden");
                }
            }
            "origin" | "transfer-encoding" => return Err("403 Forbidden"),
            _ => {}
        }
    }
    if !authenticated {
        return Err("401 Unauthorized");
    }
    if method == "POST" && !json {
        return Err("415 Unsupported Media Type");
    }
    let length = match length {
        None if method == "POST" => return Err("411 Length Required"),
        length => length.unwrap_or(0),
    };
    if length > max_body {
        return Err("413 Content Too Large");
    }
    Ok(Head {
        method: method.into(),
        path: path.into(),
        length,
        expects,
    })
}

pub(crate) fn read_body(stream: &mut impl Read, head: &Head) -> Result<Vec<u8>, &'static str> {
    let mut body = vec![0; head.length];
    stream.read_exact(&mut body).map_err(|_| BAD_REQUEST)?;
    Ok(body)
}

/// A whole request from a connection, within `PATIENCE`.
pub(crate) fn read_request(
    stream: &mut TcpStream,
    key: &str,
    max_body: usize,
) -> Result<(Head, Vec<u8>), &'static str> {
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
    let deadline = Instant::now() + PATIENCE;
    let head = read_head(&mut DeadlineReader { stream, deadline }, key, max_body)?;
    if head.expects {
        let _ = stream.write_all(b"HTTP/1.1 100 Continue\r\n\r\n");
    }
    let body = read_body(&mut DeadlineReader { stream, deadline }, &head)?;
    Ok((head, body))
}

/// Answers and says goodbye. Closing with something left to read would cut the
/// answer off, so what the other side still had to say is thrown away first.
pub(crate) fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let kind = if body.is_empty() {
        ""
    } else {
        "Content-Type: application/json\r\n"
    };
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\n{kind}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.shutdown(Shutdown::Write);
    let mut rest = DeadlineReader {
        stream,
        deadline: Instant::now() + Duration::from_millis(300),
    };
    let _ = std::io::copy(&mut (&mut rest).take(256 * 1024), &mut std::io::sink());
}

struct DeadlineReader<'a> {
    stream: &'a mut TcpStream,
    deadline: Instant,
}

impl Read for DeadlineReader<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        let remaining = self
            .deadline
            .checked_duration_since(Instant::now())
            .filter(|left| !left.is_zero())
            .ok_or(std::io::ErrorKind::TimedOut)?;
        self.stream.set_read_timeout(Some(remaining))?;
        self.stream.read(buffer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn head(request: &str) -> Result<Head, &'static str> {
        read_head(&mut request.as_bytes(), "key", 10)
    }

    #[test]
    fn only_a_program_with_the_key_gets_in() {
        let post = |extra: &str| {
            head(&format!(
                "POST /v1/x HTTP/1.1\r\nContent-Type: application/json\r\n{extra}\r\n"
            ))
        };
        let key = "Authorization: Bearer key\r\n";
        let good = post(&format!(
            "{key}Host: 127.0.0.1:80\r\nContent-Length: 10\r\n"
        ));
        assert_eq!(good.unwrap().length, 10);
        for (extra, status) in [
            ("Content-Length: 2\r\n".to_string(), "401"),
            (
                "Authorization: Bearer kez\r\nContent-Length: 2\r\n".into(),
                "401",
            ),
            (
                "Authorization: Bearer ke\r\nContent-Length: 2\r\n".into(),
                "401",
            ),
            (format!("{key}Origin: null\r\nContent-Length: 2\r\n"), "403"),
            (
                format!("{key}Host: evil.test:80\r\nContent-Length: 2\r\n"),
                "403",
            ),
            (format!("{key}Transfer-Encoding: chunked\r\n"), "403"),
            (key.into(), "411"),
            (format!("{key}Content-Length: 11\r\n"), "413"),
            (format!("{key}Content-Length: -1\r\n"), "400"),
            (
                format!("{key}Content-Length: 2\r\nContent-Length: 3\r\n"),
                "400",
            ),
        ] {
            assert!(post(&extra).unwrap_err().starts_with(status), "{extra}");
        }
    }

    #[test]
    fn requests_that_are_not_http_are_refused() {
        for request in [
            "",
            "\r\n\r\n",
            "GET /\r\n\r\n",
            "GET / HTTP/1.0\r\n\r\n",
            "GET / x HTTP/1.1\r\n\r\n",
            "GET / HTTP/1.1\r\nnothing\r\n\r\n",
        ] {
            assert_eq!(head(request), Err(BAD_REQUEST), "{request:?}");
        }
        let endless = format!("GET / HTTP/1.1\r\nX: {}", "x".repeat(MAX_HEADERS));
        assert!(head(&endless).unwrap_err().starts_with("431"));
        // Only what brings a body has to say what it is.
        let delete = head("DELETE /v1/x HTTP/1.1\r\nAuthorization: Bearer key\r\n\r\n");
        assert_eq!(delete.unwrap().length, 0);
    }

    #[test]
    fn keys_are_long_and_never_repeat() {
        let (one, other) = (new_key().unwrap(), new_key().unwrap());
        assert_eq!(one.len(), 64);
        assert_ne!(one, other);
        assert!(same_key(&one, &one) && !same_key(&one, &other));
    }
}
