use dui4_core::NodeId;

/// Focus ring: collects focusable nodes in component tree order; Tab / Shift+Tab cycle through them.
/// The visible ring follows focus-visible semantics: only keyboard-driven focus shows it.
#[derive(Default)]
pub struct FocusManager {
    focused: Option<NodeId>,
    order: Vec<NodeId>,
    keyboard: bool,
}

impl FocusManager {
    pub fn focused(&self) -> Option<NodeId> {
        self.focused
    }

    /// Whether the focused node should render the focus ring (keyboard-acquired focus).
    pub fn ring(&self) -> bool {
        self.focused.is_some() && self.keyboard
    }

    pub fn focus(&mut self, node: NodeId) -> bool {
        self.keyboard = false;
        if self.focused == Some(node) {
            false
        } else {
            self.focused = Some(node);
            true
        }
    }

    pub fn blur(&mut self) -> bool {
        self.keyboard = false;
        self.focused.take().is_some()
    }

    pub fn focus_next(&mut self) -> bool {
        self.step(true)
    }

    pub fn focus_prev(&mut self) -> bool {
        self.step(false)
    }

    pub(crate) fn can_focus(&self, node: NodeId) -> bool {
        self.order.contains(&node)
    }

    pub(crate) fn set_order(&mut self, order: Vec<NodeId>) {
        if let Some(f) = self.focused {
            if !order.contains(&f) {
                self.focused = None;
                self.keyboard = false;
            }
        }
        self.order = order;
    }

    pub(crate) fn step(&mut self, forward: bool) -> bool {
        if self.order.is_empty() {
            return self.blur();
        }
        let next = match self
            .focused
            .and_then(|f| self.order.iter().position(|&n| n == f))
        {
            Some(i) => {
                let len = self.order.len();
                let j = if forward {
                    (i + 1) % len
                } else {
                    (i + len - 1) % len
                };
                self.order[j]
            }
            None => {
                if forward {
                    self.order[0]
                } else {
                    *self.order.last().unwrap()
                }
            }
        };
        let already_focused = self.focused == Some(next) && self.keyboard;
        self.focused = Some(next);
        self.keyboard = true;
        !already_focused
    }
}
