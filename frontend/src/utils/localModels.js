export const localModels = {
  tutor: {
    label: 'Qwen3 · 0.6B',
    repo: 'onnx-community/Qwen3-0.6B-ONNX',
    revision: '79346d370dfae34801d26993fda9ae2372900fd0',
    path: 'qwen3/',
    size: '650 MB',
  },
  compact: {
    label: 'SmolLM2 · 360M',
    repo: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    revision: 'a10cc1512eabd3dde888204e902eca88bddb4951',
    path: '',
    size: '385 MB',
  },
};

export const modelBase = model => 'https://huggingface.co/' + model.repo + '/resolve/' + model.revision + '/';
