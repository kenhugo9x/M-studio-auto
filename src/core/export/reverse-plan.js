// Chia khung hình thành từng nhóm, đi từ cuối về đầu, để đảo chiều mà chỉ giữ vài khung trong bộ nhớ.
// Bộ giải mã chỉ bắt đầu được ở khung chính, nên một nhóm không bao giờ vắt qua khung chính.
export function* groupsBackwards(frames, hold) {
  let end = frames.length;
  while (end > 0) {
    let start = end - 1;
    while (start > 0 && end - start < hold && !frames[start].key) start -= 1;
    yield frames.slice(start, end);
    end = start;
  }
}
