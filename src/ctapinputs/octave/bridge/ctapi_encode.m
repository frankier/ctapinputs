function out = ctapi_encode(x)
  if isa(x, 'ctapi_deferred')
    error('An unresolved measurement value was used in pipeline configuration');
  elseif isa(x, 'function_handle')
    info = functions(x);
    if !strcmp(info.type, 'simple')
      error('Unsupported closure or scoped function: %s', func2str(x));
    endif
    out = struct('$type','function','id',func2str(x),'file',which(func2str(x)));
  elseif ischar(x) && (rows(x) == 1 || isequal(size(x),[0 0]))
    out = x;
  elseif isstruct(x) && isscalar(x)
    if isfield(x,'$type')
      keys = fieldnames(x)';
      values = cellfun(@(k) ctapi_encode(x.(k)),keys,'UniformOutput',false);
      out = struct('$type','record','keys',{keys},'values',{values});
      return;
    endif
    out = struct();
    for key = fieldnames(x)'
      out.(key{1}) = ctapi_encode(x.(key{1}));
    endfor
  elseif iscell(x) || isstruct(x)
    data = cell(1,numel(x));
    for n = 1:numel(x)
      if iscell(x), data{n}=ctapi_encode(x{n}); else data{n}=ctapi_encode(x(n)); endif
    endfor
    out = struct('$type',class(x),'shape',size(x),'data',{data});
    if isstruct(x), out.fields = fieldnames(x)'; endif
  elseif isnumeric(x) || islogical(x) || ischar(x)
    if issparse(x), error('Sparse parameter arrays require a codec'); endif
    if !isreal(x)
      out = struct('$type','complex','real',ctapi_encode(real(x)),'imag',ctapi_encode(imag(x)));
    elseif isscalar(x) && (isa(x,'double') || islogical(x)) && isfinite(x)
      out = x;
    else
      data = cell(1,numel(x));
      for n=1:numel(x)
        v = x(n);
        if ischar(v), data{n}=double(v);
        elseif isinteger(v), data{n}=sprintf('%d',v);
        elseif !isfinite(v), data{n}=num2str(v);
        else data{n}=v; endif
      endfor
      out=struct('$type','array','dtype',class(x),'shape',size(x),'data',{data});
    endif
  else
    error('Unsupported CTAP parameter class %s', class(x));
  endif
endfunction
