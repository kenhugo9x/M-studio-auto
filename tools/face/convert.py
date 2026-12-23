"""Đổi blaze_face_short_range.tflite (Google MediaPipe, Apache 2.0) thành face.bin cho bộ chạy trong face.c.

Cách dùng: python convert.py blaze_face_short_range.tflite vendor/face/face.bin
Cần: pip install tflite numpy
Tệp ra: "MSF1", số lệnh, số trọng số, số float của vùng nhớ tạm, chỗ hình vào, bốn chỗ ra (điểm 16, điểm 8, khung 16, khung 8),
lệnh (int32), trọng số (float16).
"""
import struct
import sys

import numpy as np
import tflite

NAMES = {v: k for k, v in vars(tflite.BuiltinOperator).items() if isinstance(v, int)}
CODES = {'CONV_2D': 1, 'DEPTHWISE_CONV_2D': 2, 'ADD': 3, 'RELU': 4, 'MAX_POOL_2D': 5, 'PAD': 6}


def main(source, target):
    model = tflite.Model.GetRootAsModel(open(source, 'rb').read(), 0)
    graph = model.Subgraphs(0)
    shape = lambda i: [int(d) for d in graph.Tensors(i).ShapeAsNumpy()]
    halves, ops, heads = {}, [], []
    for i in range(graph.OperatorsLength()):
        op = graph.Operators(i)
        code = model.OperatorCodes(op.OpcodeIndex())
        name = NAMES[max(code.BuiltinCode(), code.DeprecatedBuiltinCode())]
        if name == 'DEQUANTIZE':
            data = model.Buffers(graph.Tensors(op.Inputs(0)).Buffer()).DataAsNumpy()
            halves[op.Outputs(0)] = np.frombuffer(data.tobytes(), np.float16)
        elif name == 'RESHAPE':
            heads.append(op.Inputs(0))
        elif name != 'CONCATENATION':
            ops.append((name, op))
    assert [shape(t)[1:] for t in heads] == [[16, 16, 2], [8, 8, 6], [16, 16, 32], [8, 8, 96]]

    # Mỗi hình trung gian giữ chỗ tới lần dùng cuối rồi nhường chỗ.
    last = {op.Inputs(j): step for step, (_, op) in enumerate(ops) for j in range(op.InputsLength())}
    last.update({t: len(ops) for t in heads})
    placed, live, weights, table = {}, [], [], []
    used = 0

    def place(tensor, step):
        size = (int(np.prod(shape(tensor))) + 3) // 4 * 4
        live[:] = [x for x in live if x[2] >= step]
        at = 0
        for begin, end, _ in sorted(live):
            if begin - at >= size:
                break
            at = max(at, end)
        live.append((at, at + size, last[tensor]))
        placed[tensor] = at

    def store(tensor, order=None):
        nonlocal used
        data = halves[tensor]
        if order is not None:
            data = np.ascontiguousarray(data.reshape(shape(tensor)).transpose(order)).reshape(-1)
        weights.append(data)
        used += len(data)
        return used - len(data)

    place(graph.Inputs(0), 0)
    for step, (name, op) in enumerate(ops):
        first, out = op.Inputs(0), op.Outputs(0)
        place(out, step)
        ih, iw, ic = shape(first)[1:]
        oh, ow, oc = shape(out)[1:]
        second = extra = kh = kw = sh = sw = top = left = act = 0
        if name in ('CONV_2D', 'DEPTHWISE_CONV_2D'):
            options = tflite.Conv2DOptions() if name == 'CONV_2D' else tflite.DepthwiseConv2DOptions()
            options.Init(op.BuiltinOptions().Bytes, op.BuiltinOptions().Pos)
            sh, sw, act = options.StrideH(), options.StrideW(), options.FusedActivationFunction()
            kh, kw = shape(op.Inputs(1))[1:3]
            if options.Padding() == tflite.Padding.SAME:
                top = max(0, (oh - 1) * sh + kh - ih) // 2
                left = max(0, (ow - 1) * sw + kw - iw) // 2
            second = store(op.Inputs(1), (1, 2, 3, 0) if name == 'CONV_2D' else None)
            extra = store(op.Inputs(2))
        elif name == 'ADD':
            second = placed[op.Inputs(1)]
        elif name == 'MAX_POOL_2D':
            assert (ih, iw) == (oh * 2, ow * 2)
        assert act in (0, 1), act
        table.append([CODES[name], placed[first], second, extra, placed[out], ih, iw, ic, oh, ow, oc, kh, kw, sh, sw, top, left, act])
    arena = max(at + int(np.prod(shape(t))) + 3 for t, at in placed.items())
    with open(target, 'wb') as f:
        f.write(struct.pack('<4s8i', b'MSF1', len(table), used, arena, placed[graph.Inputs(0)], *(placed[t] for t in heads)))
        f.write(np.array(table, np.int32).tobytes())
        f.write(np.concatenate(weights).astype(np.float16).tobytes())
    print(len(table), 'lệnh,', used, 'trọng số, vùng nhớ', arena * 4 // 1024, 'KB')


main(*sys.argv[1:3])
