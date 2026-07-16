// Message types sent client → server
export const CLIENT_MSG = {
  REGISTER: "register",           // "I'm client-A, I'm online"
  DOWNLOAD_START: "download_start", // metadata: size, hash to expect
  DOWNLOAD_END: "download_end",     // all chunks sent
  ERROR: "error",                   // file missing, read failed
};

// Message types sent server → client
export const SERVER_MSG = {
  REGISTERED: "registered",         // ack the registration
  DOWNLOAD_REQUEST: "download_request", // "send me the file"
};

export const CHUNK_SIZE = 64 * 1024; // 64 KB per socket frame
export const FILE_PATH_DEFAULT = "file_to_download.txt";