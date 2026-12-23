"""Đổi selfie_segmenter.tflite (Google, Apache 2.0) thành person.bin cho bộ chạy trong segment.c.

Cách dùng: python convert.py selfie_segmenter.tflite person.bin
Cần: pip install tflite numpy
Tệp ra: "MSP1", số lệnh, số float của trọng số, số float của vùng nhớ tạm, lệnh (int32), trọng số (float16).
"""
import struct
import sys

import numpy as np
import tflite

FIELDS = 18
NAMES = {v: k for k, v in vars(tflite.BuiltinOperator).items() if isinstance(v, int)}
CODES = {'CONV_2D': 1, 'DEPTHWISE_CONV_2D': 2, 'ADD': 3, 'MUL': 4, 'RELU': 5, 'HARD_SWISH': 6, 'LOGISTIC': 7,
         'AVERAGE_POOL_2D': 8, 'RESIZE_BILINEAR': 9, 'Convolution2DTransposeBias': 10}


def main(source, target):
    raw = open(source, 'rb').read()
    model = tflite.Model.GetRootAsModel(raw, 0)
    graph = model.Subgraphs(0)

    def shape(i):
        dims = graph.Tensors(i).ShapeAsNumpy()
        return [int(d) for d in dims]

    halves = {}
    ops = []
    for i in range(graph.OperatorsLength()):
        op = graph.Operators(i)
        code = model.OperatorCodes(op.OpcodeIndex())
        name = code.CustomCode().decode() if code.CustomCode() else NAMES[max(code.BuiltinCode(), code.DeprecatedBuiltinCode())]
        if name == 'DEQUANTIZE':
            data = model.Buffers(graph.Tensors(op.Inputs(0)).Buffer()).DataAsNumpy()
            halves[op.Outputs(0)] = np.frombuffer(data.tobytes(), np.float16)
        else:
            ops.append((name, op))

    # Mỗi hình trung gian giữ chỗ từ lúc được tính tới lần dùng cuối, rồi nhường chỗ.
    last = {}
    for step, (_, op) in enumerate(ops):
        for j in range(op.InputsLength()):
            last[op.Inputs(j)] = step
    last[graph.Outputs(0)] = len(ops)
    placed = {}
    live = []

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

    weights = []
    used = 0

    def store(tensor, order=None):
        nonlocal used
        data = halves[tensor]
        if order is not None:
            data = np.ascontiguousarray(data.reshape(shape(tensor)).transpose(order)).reshape(-1)
        data = np.pad(data, (0, -len(data) % 4))
        weights.append(data)
        used += len(data)
        return used - len(data)

    place(graph.Inputs(0), 0)
    table = []
    for step, (name, op) in enumerate(ops):
        out = op.Outputs(0)
        place(out, step)
        first = op.Inputs(0)
        ih, iw, ic = shape(first)[1:]
        oh, ow, oc = shape(out)[1:]
        second = extra = kh = kw = sh = sw = top = left = act = 0
        if name in ('CONV_2D', 'DEPTHWISE_CONV_2D'):
            options = tflite.Conv2DOptions() if name == 'CONV_2D' else tflite.DepthwiseConv2DOptions()
            options.Init(op.BuiltinOptions().Bytes, op.BuiltinOptions().Pos)
            assert options.DilationHFactor() == options.DilationWFactor() == 1
            sh, sw, act = options.StrideH(), options.StrideW(), options.FusedActivationFunction()
            kh, kw = shape(op.Inputs(1))[1:3]
            if options.Padding() == tflite.Padding.SAME:
                top = max(0, (oh - 1) * sh + kh - ih) // 2
                left = max(0, (ow - 1) * sw + kw - iw) // 2
            # Tích chập: xếp theo (cao, rộng, vào, ra) để nhân một điểm vào với cả hàng kênh ra.
            second = store(op.Inputs(1), (1, 2, 3, 0) if name == 'CONV_2D' else None)
            extra = store(op.Inputs(2))
        elif name == 'Convolution2DTransposeBias':
            kh, kw = shape(op.Inputs(1))[1:3]
            sh, sw = oh // ih, ow // iw
            second, extra = store(op.Inputs(1)), store(op.Inputs(2))
        elif name in ('ADD', 'MUL'):
            options = tflite.AddOptions() if name == 'ADD' else tflite.MulOptions()
            options.Init(op.BuiltinOptions().Bytes, op.BuiltinOptions().Pos)
            act = options.FusedActivationFunction()
            second, kh = placed[op.Inputs(1)], shape(op.Inputs(1))[1]
        elif name == 'RESIZE_BILINEAR':
            options = tflite.ResizeBilinearOptions()
            options.Init(op.BuiltinOptions().Bytes, op.BuiltinOptions().Pos)
            kh, kw = int(options.AlignCorners()), int(options.HalfPixelCenters())
        elif name == 'AVERAGE_POOL_2D':
            assert (oh, ow) == (1, 1)
        assert act in (0, 1), act
        table.append([CODES[name], placed[first], second, extra, placed[out], ih, iw, ic, oh, ow, oc, kh, kw, sh, sw, top, left, act])
        assert len(table[-1]) == FIELDS
    arena = max(at + int(np.prod(shape(t))) + 3 for t, at in placed.items())
    # Cuối bảng: chỗ của hình vào và mặt nạ ra.
    head = struct.pack('<4s5i', b'MSP1', len(table), used, arena, placed[graph.Inputs(0)], placed[graph.Outputs(0)])
    with open(target, 'wb') as f:
        f.write(head)
        f.write(np.array(table, np.int32).tobytes())
        f.write(np.concatenate(weights).astype(np.float16).tobytes())
    print(len(table), 'lệnh,', used, 'trọng số, vùng nhớ', arena * 4 // 1024, 'KB')


main(*sys.argv[1:3])
