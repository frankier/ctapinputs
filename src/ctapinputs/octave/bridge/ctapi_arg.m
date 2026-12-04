function value = ctapi_arg(value)
  % jsondecode changes "$type" to "x_type". Cells require explicit tags when
  % their contents could also be decoded as a homogeneous numeric vector.
  if isstruct(value) && isfield(value,'x_type')
    if strcmp(value.x_type,'cell')
      data = value.data;
      if !iscell(data), data = num2cell(data); endif
      value = reshape(cellfun(@ctapi_arg,data,'UniformOutput',false),value.shape');
    elseif strcmp(value.x_type,'array')
      value = reshape(cast(value.data,value.dtype),value.shape');
    else
      error('Unsupported invocation argument tag: %s',value.x_type);
    endif
  elseif isnumeric(value) && iscolumn(value)
    value = value';
  elseif iscell(value)
    value = cellfun(@ctapi_arg,value,'UniformOutput',false);
  endif
endfunction
