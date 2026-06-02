"""A deterministic, SAFE expression evaluator over named numeric bindings.

This is the agent's eventual "table math" tool, exposed now for the Table
Workbench. Every calculation is an INSPECTABLE node: named inputs -> formula ->
result, with a post-order evaluation trace. The renderer can replay that trace
to show the computation graph.

Safety model
------------
We parse with the stdlib :mod:`ast` module (``ast.parse(expr, mode="eval")``)
and walk a strict WHITELIST. We NEVER call ``eval()``/``exec()`` and never touch
attributes, subscripts, comprehensions, lambdas, or names that are not bound.
Any disallowed construct (or a user-input error like a syntax error, an unknown
name, or division by zero) is reported in-band via ``ComputeResult.error`` with
``result=None``; ``evaluate`` never raises for user-input errors.
"""

from __future__ import annotations

import ast
import math
from typing import Callable, Dict, List, Optional

from .compute_models import (
    ComputeBinding,
    ComputeFunctionDoc,
    ComputeResult,
    ComputeStep,
)


class _EvalError(Exception):
    """Internal: a user-input error to be reported in-band (never re-raised)."""


# --- whitelisted functions --------------------------------------------------
# Each entry: name -> (callable, signature, description). The callables receive
# already-evaluated numeric arguments (floats). They may raise _EvalError for
# domain errors (e.g. division by zero); the walker turns that into result=None.


def _pct_change(old: float, new: float) -> float:
    if old == 0:
        raise _EvalError("pct_change: division by zero (old == 0)")
    return (new - old) / old


def _cagr(begin: float, end: float, years: float) -> float:
    if begin == 0:
        raise _EvalError("cagr: division by zero (begin == 0)")
    if years == 0:
        raise _EvalError("cagr: division by zero (years == 0)")
    base = end / begin
    if base < 0:
        raise _EvalError("cagr: cannot take a fractional power of a negative base")
    return base ** (1.0 / years) - 1.0


def _ratio(a: float, b: float) -> float:
    if b == 0:
        raise _EvalError("ratio: division by zero (b == 0)")
    return a / b


def _pct_of(part: float, whole: float) -> float:
    if whole == 0:
        raise _EvalError("pct_of: division by zero (whole == 0)")
    return part / whole


def _abs(x: float) -> float:
    return abs(x)


def _min(*args: float) -> float:
    if not args:
        raise _EvalError("min: requires at least one argument")
    return min(args)


def _max(*args: float) -> float:
    if not args:
        raise _EvalError("max: requires at least one argument")
    return max(args)


# Functions that semantically produce a ratio/percentage (drives `formatted`).
_PERCENT_FUNCS = frozenset({"pct_change", "growth", "cagr", "ratio", "pct_of"})

_FUNCTIONS: Dict[str, Callable[..., float]] = {
    "pct_change": _pct_change,
    "growth": _pct_change,  # alias of pct_change
    "cagr": _cagr,
    "ratio": _ratio,
    "pct_of": _pct_of,
    "abs": _abs,
    "min": _min,
    "max": _max,
}

_FUNCTION_DOCS: List[ComputeFunctionDoc] = [
    ComputeFunctionDoc(
        name="pct_change",
        signature="pct_change(old, new)",
        description="Percent change from old to new: (new - old) / old.",
    ),
    ComputeFunctionDoc(
        name="growth",
        signature="growth(old, new)",
        description="Alias of pct_change: period-over-period growth (new - old) / old.",
    ),
    ComputeFunctionDoc(
        name="cagr",
        signature="cagr(begin, end, years)",
        description="Compound annual growth rate: (end / begin) ** (1 / years) - 1.",
    ),
    ComputeFunctionDoc(
        name="ratio",
        signature="ratio(a, b)",
        description="Simple ratio a / b (e.g. a margin or coverage ratio).",
    ),
    ComputeFunctionDoc(
        name="pct_of",
        signature="pct_of(part, whole)",
        description="Fraction of a whole: part / whole (rendered as a percent).",
    ),
    ComputeFunctionDoc(
        name="abs",
        signature="abs(x)",
        description="Absolute value of x.",
    ),
    ComputeFunctionDoc(
        name="min",
        signature="min(a, b, ...)",
        description="Smallest of the given numbers.",
    ),
    ComputeFunctionDoc(
        name="max",
        signature="max(a, b, ...)",
        description="Largest of the given numbers.",
    ),
]


def functions() -> List[ComputeFunctionDoc]:
    """Return docs for every built-in the evaluator understands."""
    return list(_FUNCTION_DOCS)


# --- the AST walker ---------------------------------------------------------

# Whitelisted binary / unary operators -> the numeric operation to perform.
_BINOPS: Dict[type, Callable[[float, float], float]] = {
    ast.Add: lambda a, b: a + b,
    ast.Sub: lambda a, b: a - b,
    ast.Mult: lambda a, b: a * b,
    ast.Div: lambda a, b: a / b,
    ast.Pow: lambda a, b: a ** b,
    ast.Mod: lambda a, b: a % b,
}

_UNARYOPS: Dict[type, Callable[[float], float]] = {
    ast.UAdd: lambda a: +a,
    ast.USub: lambda a: -a,
}


class _Walker:
    """Recursively evaluates a whitelisted AST, appending a post-order trace.

    Each evaluated sub-node appends a ``ComputeStep`` AFTER its children, so the
    ``steps`` list is in post-order: leaves first, the top-level node last.
    """

    def __init__(self, bindings: Dict[str, float]) -> None:
        self._bindings = bindings
        self.steps: List[ComputeStep] = []

    def eval(self, node: ast.AST) -> float:
        method = getattr(self, f"_eval_{type(node).__name__}", None)
        if method is None:
            raise _EvalError(f"unsupported syntax: {type(node).__name__}")
        value = method(node)
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            raise _EvalError("expression did not evaluate to a number")
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            raise _EvalError("expression produced a non-finite number")
        value = float(value)
        self.steps.append(ComputeStep(expression=ast.unparse(node), value=value))
        return value

    # -- leaves --
    def _eval_Constant(self, node: ast.Constant) -> float:
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise _EvalError("only numeric constants are allowed")
        return float(node.value)

    def _eval_Name(self, node: ast.Name) -> float:
        if node.id not in self._bindings:
            raise _EvalError(f"unknown name: {node.id!r} (not in bindings)")
        return float(self._bindings[node.id])

    # -- operators --
    def _eval_BinOp(self, node: ast.BinOp) -> float:
        op = _BINOPS.get(type(node.op))
        if op is None:
            raise _EvalError(f"unsupported operator: {type(node.op).__name__}")
        left = self.eval(node.left)
        right = self.eval(node.right)
        if type(node.op) in (ast.Div, ast.Mod) and right == 0:
            raise _EvalError("division by zero")
        if type(node.op) is ast.Pow and left < 0 and not float(right).is_integer():
            raise _EvalError("cannot take a fractional power of a negative base")
        return op(left, right)

    def _eval_UnaryOp(self, node: ast.UnaryOp) -> float:
        op = _UNARYOPS.get(type(node.op))
        if op is None:
            raise _EvalError(f"unsupported unary operator: {type(node.op).__name__}")
        return op(self.eval(node.operand))

    # -- calls --
    def _eval_Call(self, node: ast.Call) -> float:
        if not isinstance(node.func, ast.Name):
            raise _EvalError("only direct calls to built-in functions are allowed")
        name = node.func.id
        fn = _FUNCTIONS.get(name)
        if fn is None:
            raise _EvalError(f"unknown function: {name!r}")
        if node.keywords:
            raise _EvalError(f"{name}: keyword arguments are not supported")
        args = [self.eval(arg) for arg in node.args]
        return fn(*args)


# --- formatting -------------------------------------------------------------

# Rule (best-effort): if the top-level node is a call to a percent-style
# function (pct_change/growth/cagr/ratio/pct_of) OR (|result| <= 1 AND the
# expression text contains a division "/"), render as a percent ("25.34%").
# Otherwise render thousands-grouped: integers with comma separators
# ("383,285,000,000"), non-integers grouped with up to 4 decimals.


def _top_is_percent_call(tree: ast.Expression) -> bool:
    body = tree.body
    return (
        isinstance(body, ast.Call)
        and isinstance(body.func, ast.Name)
        and body.func.id in _PERCENT_FUNCS
    )


def _format_result(result: float, expression: str, tree: Optional[ast.Expression]) -> str:
    as_percent = False
    if tree is not None and _top_is_percent_call(tree):
        as_percent = True
    elif abs(result) <= 1 and "/" in expression:
        as_percent = True

    if as_percent:
        return f"{result * 100:.2f}%"

    if float(result).is_integer():
        return f"{int(result):,}"
    # Group the integer part; trim trailing zeros on a 4-decimal rendering.
    grouped = f"{result:,.4f}".rstrip("0").rstrip(".")
    return grouped


# --- public entry point -----------------------------------------------------


def evaluate(expression: str, bindings: Dict[str, float]) -> ComputeResult:
    """Evaluate ``expression`` over ``bindings``, returning an inspectable result.

    Never raises for user-input errors: a syntax error, an unknown name, a
    disallowed construct, or division by zero all surface via
    ``ComputeResult.error`` with ``result=None`` and an empty/partial trace.
    """
    binding_models = [
        ComputeBinding(name=name, value=float(value)) for name, value in bindings.items()
    ]

    def _fail(message: str, steps: Optional[List[ComputeStep]] = None) -> ComputeResult:
        return ComputeResult(
            expression=expression,
            bindings=binding_models,
            result=None,
            formatted="",
            steps=steps or [],
            error=message,
        )

    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        return _fail(f"syntax error: {exc.msg}")
    except (ValueError, MemoryError, RecursionError) as exc:  # noqa: BLE001
        return _fail(f"could not parse expression: {exc}")

    if not isinstance(tree, ast.Expression):
        return _fail("expected a single expression")

    walker = _Walker(bindings)
    try:
        result = walker.eval(tree.body)
    except _EvalError as exc:
        # Keep any partial trace gathered before the error, for debugging.
        return _fail(str(exc), steps=walker.steps)
    except ZeroDivisionError:
        return _fail("division by zero", steps=walker.steps)
    except (OverflowError, ValueError) as exc:  # noqa: BLE001
        return _fail(f"arithmetic error: {exc}", steps=walker.steps)

    return ComputeResult(
        expression=expression,
        bindings=binding_models,
        result=result,
        formatted=_format_result(result, expression, tree),
        steps=walker.steps,
        error=None,
    )
