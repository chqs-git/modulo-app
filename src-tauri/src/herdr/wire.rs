use std::io::{Error, ErrorKind, Read, Result};

pub const CALLS: u32 = 0;

pub const DATA: u8 = 0;
pub const CREDIT: u8 = 1;
pub const CLOSE: u8 = 2;
pub const RESIZE: u8 = 3;
// What herdr-core calls a viewer's colours. Its schema names the frame but not this number.
pub const FACTS: u8 = 5;

const HEADER: usize = 9;
const MAX_PAYLOAD: usize = 16 << 20;

pub struct Frame {
    pub channel: u32,
    pub kind: u8,
    pub payload: Vec<u8>,
}

pub fn encode_frame(channel: u32, kind: u8, payload: &[u8]) -> Result<Vec<u8>> {
    check_length(payload.len())?;
    let mut frame = Vec::with_capacity(HEADER + payload.len());
    frame.extend(channel.to_le_bytes());
    frame.push(kind);
    frame.extend((payload.len() as u32).to_le_bytes());
    frame.extend(payload);
    Ok(frame)
}

pub fn read_frame(from: &mut impl Read) -> Result<Frame> {
    let mut header = [0; HEADER];
    from.read_exact(&mut header)?;
    let [c0, c1, c2, c3, kind, l0, l1, l2, l3] = header;
    let length = u32::from_le_bytes([l0, l1, l2, l3]) as usize;
    check_length(length)?;
    let mut payload = vec![0; length];
    from.read_exact(&mut payload)?;
    Ok(Frame {
        channel: u32::from_le_bytes([c0, c1, c2, c3]),
        kind,
        payload,
    })
}

fn check_length(length: usize) -> Result<()> {
    if length > MAX_PAYLOAD {
        return Err(Error::new(
            ErrorKind::InvalidData,
            "more than 16 MiB in one message",
        ));
    }
    Ok(())
}
